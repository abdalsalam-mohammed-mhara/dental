<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\AppointmentReminder;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Services\AppointmentService;
use App\Services\ReminderService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** The desk's waiting list and the reminder log (appointments.manage). */
class WaitlistController extends Controller
{
    use ListsResources;

    public function __construct(protected TenantContext $tenant, protected AppointmentService $appointments, protected ReminderService $reminders) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('appointments.manage');
        $query = WaitlistEntry::with(['patient:id,first_name,last_name,file_number,phone', 'doctor:id,name', 'service:id,name', 'appointment:id,starts_at,status'])
            ->orderByDesc('is_urgent');
        // A doctor's slot also suits those who accept any doctor.
        if ($doctor = $request->query('doctor')) {
            $query->where(fn ($q) => $q->where('doctor_id', $doctor)->orWhereNull('doctor_id'));
        }

        return response()->json($this->paginateList($request, $query, [], ['status'], ['created_at'], 'created_at'));
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('appointments.manage');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'patient_id' => ['required', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('user_type', User::TYPE_STAFF)],
            'service_id' => ['nullable', 'integer', Rule::exists('services', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'from_date' => ['nullable', 'date_format:Y-m-d'],
            'to_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from_date'],
            'period' => ['sometimes', 'in:any,morning,evening'],
            'is_urgent' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);
        if (WaitlistEntry::where('patient_id', $data['patient_id'])->where('status', 'waiting')->where('doctor_id', $data['doctor_id'] ?? null)->exists()) {
            throw ValidationException::withMessages(['patient_id' => 'المريض موجود في قائمة الانتظار لهذا الطبيب.']);
        }
        $entry = new WaitlistEntry($data);
        $entry->created_by = $request->user()->id;
        $entry->save();

        return response()->json(['data' => $entry->fresh()->load(['patient:id,first_name,last_name,file_number,phone', 'doctor:id,name'])], 201);
    }

    /** Books the slot that freed up and closes the entry, both or neither. */
    public function book(Request $request, WaitlistEntry $entry): JsonResponse
    {
        $this->authorize('appointments.manage');
        $data = $request->validate(['starts_at' => ['required', 'date'], 'doctor_id' => ['required', 'integer']]);

        $appointment = DB::transaction(function () use ($entry, $data, $request) {
            $entry = WaitlistEntry::lockForUpdate()->findOrFail($entry->id);
            if ($entry->status !== 'waiting') {
                throw ValidationException::withMessages(['status' => 'هذا الطلب لم يعد في الانتظار.']);
            }
            $appointment = $this->appointments->book([
                'patient_id' => $entry->patient_id, 'doctor_id' => (int) $data['doctor_id'], 'service_id' => $entry->service_id,
                'branch_id' => $entry->branch_id, 'starts_at' => $data['starts_at'], 'notes' => $entry->notes,
            ], $request->user());
            $entry->forceFill(['status' => 'booked', 'appointment_id' => $appointment->id])->save();

            return $appointment;
        });

        return response()->json(['data' => $appointment], 201);
    }

    public function cancel(WaitlistEntry $entry): JsonResponse
    {
        $this->authorize('appointments.manage');
        abort_unless($entry->status === 'waiting', 422, 'هذا الطلب لم يعد في الانتظار.');
        $entry->forceFill(['status' => 'cancelled'])->save();

        return response()->json(['data' => $entry]);
    }

    // ---------------------------------------------------------------- reminders

    public function reminders(Request $request): JsonResponse
    {
        $this->authorize('appointments.manage');
        $query = AppointmentReminder::with(['appointment:id,patient_id,starts_at,status', 'appointment.patient:id,first_name,last_name,file_number'])->whereHas('appointment');

        return response()->json($this->paginateList($request, $query, [], ['status', 'channel'], ['created_at'], '-created_at'));
    }

    /** The ready message and a WhatsApp link, to send by hand. */
    public function reminderText(Appointment $appointment): JsonResponse
    {
        $this->authorize('appointments.manage');
        $org = $this->tenant->organization();
        $appointment->load('patient:id,first_name,last_name,phone');

        return response()->json(['data' => ['text' => $this->reminders->text($org, $appointment), 'whatsapp_url' => $this->reminders->whatsappLink($org, $appointment)]]);
    }
}
