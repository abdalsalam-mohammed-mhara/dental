<?php

namespace App\Http\Controllers\Portal;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use App\Services\AppointmentService;
use App\Services\Notifier;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * The patient books a free slot himself, when the clinic turned it on. He sees doctors, services
 * and free times only: never other patients or why a time is taken. The limits (notice, how far
 * ahead, how many open bookings) are the clinic's settings, checked here and not in the app.
 */
class BookingController extends Controller
{
    public function __construct(protected TenantContext $tenant, protected AppointmentService $appointments) {}

    protected function settings(): array
    {
        $org = $this->tenant->organization();
        $settings = $org->setting('online_booking');
        abort_unless($settings['enabled'] && $org->hasModule('appointments'), 403, 'الحجز من البوابة غير متاح حالياً. تواصل مع العيادة.');

        return $settings;
    }

    protected function doctors()
    {
        return User::where('organization_id', $this->tenant->id())->where('user_type', User::TYPE_STAFF)->where('is_active', true)
            ->whereHas('roles', fn ($q) => $q->where('code', 'doctor'));
    }

    public function options(): JsonResponse
    {
        $settings = $this->settings();
        $tz = $this->tenant->organization()->timezone ?: config('app.timezone');
        $today = CarbonImmutable::now($tz);

        return response()->json(['data' => [
            'doctors' => $this->doctors()->orderBy('name')->get(['id', 'name']),
            'services' => Service::where('is_active', true)->orderBy('name')->get(['id', 'name', 'duration_minutes']),
            'from' => $today->toDateString(),
            'to' => $today->addDays((int) $settings['max_days_ahead'])->toDateString(),
        ]]);
    }

    public function slots(Request $request): JsonResponse
    {
        $settings = $this->settings();
        $data = $request->validate([
            'doctor_id' => ['required', 'integer'],
            'service_id' => ['nullable', 'integer'],
            'date' => ['required', 'date_format:Y-m-d'],
        ]);
        $this->doctors()->findOrFail($data['doctor_id']);

        return response()->json(['data' => $this->free((int) $data['doctor_id'], $data['service_id'] ?? null, $data['date'], $settings)]);
    }

    public function store(Request $request, Notifier $notifier): JsonResponse
    {
        $settings = $this->settings();
        $data = $request->validate([
            'doctor_id' => ['required', 'integer'],
            'service_id' => ['nullable', 'integer'],
            'starts_at' => ['required', 'date'],
            'notes' => ['nullable', 'string', 'max:300'],
        ]);
        $patient = Patient::where('user_id', $request->user()->id)->first();
        abort_unless($patient, 403, 'لا يوجد ملف مريض مرتبط بهذا الحساب.');
        $doctor = $this->doctors()->findOrFail($data['doctor_id']);

        $open = Appointment::where('patient_id', $patient->id)->where('source', 'portal')->where('starts_at', '>', now())->whereIn('status', ['scheduled', 'confirmed'])->count();
        if ($open >= $settings['max_open']) {
            throw ValidationException::withMessages(['starts_at' => "لديك {$open} حجز قائم. ألغِ أحدها أو تواصل مع العيادة."]);
        }
        $tz = $this->tenant->organization()->timezone ?: config('app.timezone');
        $start = CarbonImmutable::parse($data['starts_at'], $tz);
        // Only a slot the server itself offers: working hours, notice and horizon included.
        $offered = collect($this->free($doctor->id, $data['service_id'] ?? null, $start->setTimezone($tz)->toDateString(), $settings));
        if (! $offered->contains(fn ($slot) => CarbonImmutable::parse($slot)->equalTo($start))) {
            throw ValidationException::withMessages(['starts_at' => 'هذا الموعد لم يعد متاحاً. اختر وقتاً آخر.']);
        }

        $appointment = $this->appointments->book([
            'patient_id' => $patient->id, 'doctor_id' => $doctor->id, 'service_id' => $data['service_id'] ?? null,
            'branch_id' => $doctor->branch_id ?? $patient->branch_id ?? Branch::where('is_main', true)->value('id'),
            'starts_at' => $start->toIso8601String(), 'notes' => $data['notes'] ?? null, 'source' => 'portal',
        ], $request->user());

        $body = trim($patient->first_name.' '.$patient->last_name).' — '.$start->setTimezone($tz)->format('Y-m-d H:i');
        $notifier->toDesk($appointment->branch_id, 'appointment.portal', 'حجز جديد من بوابة المرضى', $body.' — '.$doctor->name,
            '/app/appointments?date='.$start->setTimezone($tz)->toDateString(), ['appointment_id' => $appointment->id]);
        $notifier->toUser($doctor, 'appointment.booked', 'حجز جديد', $body, '/app/my-day', ['appointment_id' => $appointment->id], $appointment->branch_id);

        return response()->json(['data' => ['id' => $appointment->id, 'starts_at' => $appointment->starts_at->toIso8601String(), 'status' => $appointment->status]], 201);
    }

    /** @return list<string> start times (ISO 8601) */
    protected function free(int $doctorId, ?int $serviceId, string $date, array $settings): array
    {
        $tz = $this->tenant->organization()->timezone ?: config('app.timezone');
        if ($date > CarbonImmutable::now($tz)->addDays((int) $settings['max_days_ahead'])->toDateString()) {
            return [];
        }
        $minutes = 30;
        if ($serviceId) {
            $minutes = (int) (Service::where('is_active', true)->findOrFail($serviceId)->duration_minutes ?: 30);
        }
        $earliest = now()->addHours((int) $settings['min_notice_hours']);

        return collect($this->appointments->availability($doctorId, $date, max($minutes, 5))['free_slots'])->pluck('starts_at')
            ->filter(fn ($at) => CarbonImmutable::parse($at)->gte($earliest))->values()->all();
    }
}
