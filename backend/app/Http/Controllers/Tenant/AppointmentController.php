<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\User;
use App\Services\AppointmentService;
use App\Services\Notifier;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Users with appointments.manage see and manage the whole schedule.
 * Users with only appointments.view (doctors by default) see their own appointments only.
 */
class AppointmentController extends Controller
{
    use ListsResources;

    public function __construct(protected AppointmentService $service, protected TenantContext $tenant, protected Notifier $notifier) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('appointments.view');

        $query = Appointment::with(['patient:id,file_number,first_name,last_name,phone', 'doctor:id,name', 'service:id,name', 'branch:id,name', 'visitOrder:id,appointment_id,status']);
        if (! $request->user()->hasPermission('appointments.manage')) {
            $query->where('doctor_id', $request->user()->id);
        }
        $this->whereLocalDateRange($request, $query, 'starts_at');

        return response()->json($this->paginateList($request, $query, [], ['doctor_id', 'patient_id', 'status', 'branch_id'], ['starts_at'], 'starts_at'));
    }

    public function show(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('appointments.view');
        $this->ensureVisible($request, $appointment);

        return response()->json(['data' => $appointment->load(['patient', 'doctor:id,name', 'service', 'branch:id,name', 'invoice'])]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('appointments.manage');
        $appointment = $this->service->book($this->validated($request), $request->user());
        $this->tellDoctor($appointment, 'appointment.booked', 'حجز جديد', $request->user());

        return response()->json(['data' => $appointment->load(['patient:id,first_name,last_name', 'doctor:id,name'])], 201);
    }

    public function update(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('appointments.manage');

        $appointment = $this->service->reschedule($appointment, $this->validated($request, true));
        $this->tellDoctor($appointment, 'appointment.rescheduled', 'تعديل موعد', $request->user());

        return response()->json(['data' => $appointment]);
    }

    public function changeStatus(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('appointments.view');
        $this->ensureVisible($request, $appointment);
        $data = $request->validate([
            'status' => ['required', Rule::in(Appointment::STATUSES)],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        // Doctors may move their own patient through the visit; front-desk actions need manage.
        $doctorSteps = ['in_progress', 'completed'];
        if (! in_array($data['status'], $doctorSteps, true)) {
            $this->authorize('appointments.manage');
        }

        $appointment = $this->service->changeStatus($appointment, $data['status'], $data['reason'] ?? null);
        if ($data['status'] === 'cancelled') {
            $this->tellDoctor($appointment, 'appointment.cancelled', 'إلغاء موعد', $request->user());
            $this->notifier->freeSlot($appointment);
        }

        return response()->json(['data' => $appointment]);
    }

    /** The doctor (or the desk) starts the session: the timer runs, the desk sees it in progress. */
    public function start(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('appointments.view');
        $this->ensureVisible($request, $appointment);

        return response()->json(['data' => $this->service->start($appointment)->load(['patient:id,file_number,first_name,last_name', 'service:id,name'])]);
    }

    /** End of the session: the timer stops; the doctor then records the visit (work order). */
    public function finish(Request $request, Appointment $appointment): JsonResponse
    {
        $this->authorize('appointments.view');
        $this->ensureVisible($request, $appointment);
        $appointment = $this->service->finish($appointment);
        $patient = $appointment->patient;
        $this->notifier->toDesk($appointment->branch_id, 'session.finished', 'انتهت جلسة '.$appointment->doctor?->name,
            'المريض '.trim(($patient?->first_name ?? '').' '.($patient?->last_name ?? '')), '/app/reception', ['appointment_id' => $appointment->id], $request->user());

        return response()->json(['data' => $appointment->load(['patient:id,file_number,first_name,last_name', 'service:id,name'])]);
    }

    protected function tellDoctor(Appointment $appointment, string $type, string $title, User $actor): void
    {
        $appointment->loadMissing(['patient:id,first_name,last_name', 'doctor']);
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $when = $appointment->starts_at->setTimezone($tz)->format('Y-m-d H:i');
        $this->notifier->toUser($appointment->doctor, $type, $title,
            trim(($appointment->patient?->first_name ?? '').' '.($appointment->patient?->last_name ?? ''))." — {$when}",
            '/app/my-day', ['appointment_id' => $appointment->id], $appointment->branch_id, $actor);
    }

    public function availability(Request $request): JsonResponse
    {
        $this->authorize('appointments.view');
        $data = $request->validate([
            'doctor_id' => ['required', 'integer'],
            'date' => ['required', 'date_format:Y-m-d'],
            'slot_minutes' => ['nullable', 'integer', 'min:5', 'max:240'],
        ]);

        return response()->json($this->service->availability((int) $data['doctor_id'], $data['date'], (int) ($data['slot_minutes'] ?? 30)));
    }

    public function doctors(): JsonResponse
    {
        $this->authorize('appointments.view');

        $query = User::where('organization_id', $this->tenant->id())->where('is_active', true)
            ->whereHas('roles', fn ($q) => $q->where('code', 'doctor'));
        // Only doctors who work in the branch(es) being viewed.
        if (($ids = app(BranchContext::class)->visibleIds()) !== null) {
            $query->whereHas('branches', fn ($q) => $q->whereIn('branches.id', $ids));
        }

        return response()->json(['data' => $query->orderBy('name')->get(['id', 'name', 'branch_id'])]);
    }

    protected function ensureVisible(Request $request, Appointment $appointment): void
    {
        abort_unless($request->user()->hasPermission('appointments.manage') || $appointment->doctor_id === $request->user()->id, 404);
    }

    protected function validated(Request $request, bool $updating = false): array
    {
        $orgId = $this->tenant->id();
        $req = $updating ? 'sometimes' : 'required';

        return $request->validate([
            'patient_id' => [$updating ? 'prohibited' : 'required', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'doctor_id' => [$req, 'integer'],
            'service_id' => ['nullable', 'integer', Rule::exists('services', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'starts_at' => [$req, 'date'],
            'duration_minutes' => ['nullable', 'integer', 'min:5', 'max:720'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
    }
}
