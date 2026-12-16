<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Service;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Booking rules enforced on the server:
 * - the doctor is an active doctor of this organization;
 * - a doctor never has two overlapping active appointments;
 * - a patient never has two overlapping active appointments;
 * - only scheduled/confirmed appointments can be moved; status follows Appointment::TRANSITIONS.
 * Each booking locks the doctor row, so two receptionists booking the same slot at the
 * same time cannot both succeed.
 */
class AppointmentService
{
    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function book(array $data, User $actor): Appointment
    {
        return DB::transaction(function () use ($data, $actor) {
            [$start, $end] = $this->interval($data);
            $this->lockDoctor($data['doctor_id']);
            $this->ensureFree($data['doctor_id'], $data['patient_id'], $start, $end);

            $appointment = new Appointment([
                'branch_id' => $data['branch_id'] ?? null,
                'patient_id' => $data['patient_id'],
                'doctor_id' => $data['doctor_id'],
                'service_id' => $data['service_id'] ?? null,
                'starts_at' => $start,
                'ends_at' => $end,
                'notes' => $data['notes'] ?? null,
            ]);
            $appointment->status = 'scheduled';
            $appointment->source = $data['source'] ?? 'staff'; // internal callers only (patient portal)
            $appointment->created_by = $actor->id;
            $appointment->save();

            $this->audit->log('appointment.created', $appointment, $start->toDateTimeString());

            return $appointment;
        });
    }

    public function reschedule(Appointment $appointment, array $data): Appointment
    {
        if (! in_array($appointment->status, ['scheduled', 'confirmed'], true)) {
            throw ValidationException::withMessages(['status' => 'لا يمكن تعديل موعد بعد حضور المريض أو إلغائه.']);
        }

        return DB::transaction(function () use ($appointment, $data) {
            // Duration: explicit value > new service's duration > keep the current length.
            $serviceChanged = array_key_exists('service_id', $data) && $data['service_id'] != $appointment->service_id;
            $merged = [
                'doctor_id' => $data['doctor_id'] ?? $appointment->doctor_id,
                'patient_id' => $appointment->patient_id,
                'service_id' => array_key_exists('service_id', $data) ? $data['service_id'] : $appointment->service_id,
                'starts_at' => $data['starts_at'] ?? $appointment->starts_at,
                'duration_minutes' => $data['duration_minutes']
                    ?? ($serviceChanged && $data['service_id'] ? null : (int) $appointment->starts_at->diffInMinutes($appointment->ends_at)),
            ];

            [$start, $end] = $this->interval($merged);
            $this->lockDoctor($merged['doctor_id']);
            $this->ensureFree($merged['doctor_id'], $merged['patient_id'], $start, $end, $appointment->id);

            $original = $appointment->getAttributes();
            $appointment->fill([
                'doctor_id' => $merged['doctor_id'],
                'service_id' => $merged['service_id'],
                'starts_at' => $start,
                'ends_at' => $end,
                'branch_id' => $data['branch_id'] ?? $appointment->branch_id,
                'notes' => array_key_exists('notes', $data) ? $data['notes'] : $appointment->notes,
            ])->save();

            $this->audit->logChanges('appointment.rescheduled', $appointment, $original);

            return $appointment;
        });
    }

    public function changeStatus(Appointment $appointment, string $status, ?string $reason = null): Appointment
    {
        if (! $appointment->canTransitionTo($status)) {
            throw ValidationException::withMessages(['status' => "لا يمكن تغيير حالة الموعد من {$appointment->status} إلى {$status}."]);
        }
        if ($status === 'cancelled' && ! $reason) {
            throw ValidationException::withMessages(['reason' => 'سبب الإلغاء مطلوب.']);
        }

        return DB::transaction(function () use ($appointment, $status, $reason) {
            // Re-activating a confirmed appointment back to scheduled keeps its slot; no re-check needed.
            $old = $appointment->status;
            $appointment->status = $status;
            // The session timer: started when the doctor takes the patient in, stopped at the end.
            if ($status === 'in_progress' && ! $appointment->started_at) {
                $appointment->started_at = now();
            }
            if ($status === 'completed') {
                $appointment->started_at ??= $appointment->finished_at ?? now();
                $appointment->finished_at = now();
            }
            if ($status === 'cancelled') {
                $appointment->cancellation_reason = $reason;
            }
            $appointment->save();
            $this->audit->log('appointment.status_changed', $appointment, $reason, ['status' => $old], ['status' => $status]);

            return $appointment;
        });
    }

    /** Doctor starts the session: the patient is marked arrived if needed, then in progress. */
    public function start(Appointment $appointment): Appointment
    {
        return DB::transaction(function () use ($appointment) {
            $appointment = Appointment::lockForUpdate()->findOrFail($appointment->id);
            if (in_array($appointment->status, ['scheduled', 'confirmed'], true)) {
                $appointment = $this->changeStatus($appointment, 'arrived');
            }
            if ($appointment->status !== 'arrived') {
                throw ValidationException::withMessages(['status' => 'لا تبدأ الجلسة إلا لموعد قائم لم يبدأ بعد.']);
            }

            return $this->changeStatus($appointment, 'in_progress');
        });
    }

    public function finish(Appointment $appointment): Appointment
    {
        if ($appointment->status !== 'in_progress') {
            throw ValidationException::withMessages(['status' => 'الجلسة ليست قيد التنفيذ.']);
        }

        return $this->changeStatus($appointment, 'completed');
    }

    /**
     * Busy intervals and free slots of a doctor on a date, in the organization's timezone.
     * Working hours come from organization settings (default 09:00–21:00).
     */
    public function availability(int $doctorId, string $date, int $slotMinutes = 30): array
    {
        $org = $this->tenant->organization();
        $tz = $this->timezone();
        $hours = $org->settings['working_hours'] ?? ['start' => '09:00', 'end' => '21:00'];

        $dayStart = CarbonImmutable::parse("{$date} {$hours['start']}", $tz)->utc();
        $dayEnd = CarbonImmutable::parse("{$date} {$hours['end']}", $tz)->utc();

        $busy = Appointment::active()->where('doctor_id', $doctorId)->overlapping($dayStart, $dayEnd)
            ->orderBy('starts_at')->get(['id', 'starts_at', 'ends_at', 'status']);

        $free = [];
        for ($slot = $dayStart; $slot->addMinutes($slotMinutes)->lessThanOrEqualTo($dayEnd); $slot = $slot->addMinutes($slotMinutes)) {
            $slotEnd = $slot->addMinutes($slotMinutes);
            $taken = $busy->contains(fn ($a) => $a->starts_at->lt($slotEnd) && $a->ends_at->gt($slot));
            if (! $taken && $slot->isFuture()) {
                $free[] = ['starts_at' => $slot->toIso8601String(), 'ends_at' => $slotEnd->toIso8601String()];
            }
        }

        return [
            'timezone' => $tz,
            'busy' => $busy->map(fn ($a) => ['id' => $a->id, 'starts_at' => $a->starts_at->toIso8601String(), 'ends_at' => $a->ends_at->toIso8601String(), 'status' => $a->status]),
            'free_slots' => $free,
        ];
    }

    protected function timezone(): string
    {
        return $this->tenant->organization()?->timezone ?: config('app.timezone');
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    protected function interval(array $data): array
    {
        // A time without an offset ("2026-12-03 10:00") is clinic wall-clock time, not UTC.
        $start = CarbonImmutable::parse($data['starts_at'], $this->timezone())->utc();
        $minutes = $data['duration_minutes'] ?? null;
        if (! $minutes && ! empty($data['service_id'])) {
            $minutes = Service::whereKey($data['service_id'])->value('duration_minutes');
        }
        $minutes = (int) ($minutes ?: 30);

        if ($minutes < 5 || $minutes > 720) {
            throw ValidationException::withMessages(['duration_minutes' => 'مدة الموعد يجب أن تكون بين 5 دقائق و12 ساعة.']);
        }

        return [$start, $start->addMinutes($minutes)];
    }

    protected function lockDoctor(int $doctorId): void
    {
        $doctor = User::whereKey($doctorId)
            ->where('organization_id', $this->tenant->id())
            ->where('user_type', User::TYPE_STAFF)
            ->where('is_active', true)
            ->whereHas('roles', fn ($q) => $q->where('code', 'doctor'))
            ->lockForUpdate()
            ->first();

        if (! $doctor) {
            throw ValidationException::withMessages(['doctor_id' => 'الطبيب غير موجود أو غير نشط في هذه المؤسسة.']);
        }
    }

    protected function ensureFree(int $doctorId, int $patientId, $start, $end, ?int $ignoreId = null): void
    {
        $base = fn () => Appointment::active()->overlapping($start, $end)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId));

        if ($clash = $base()->where('doctor_id', $doctorId)->first()) {
            throw ValidationException::withMessages(['starts_at' => sprintf(
                'الطبيب لديه موعد آخر من %s إلى %s.', $clash->starts_at->setTimezone($this->timezone())->format('H:i'), $clash->ends_at->setTimezone($this->timezone())->format('H:i'),
            )]);
        }

        if ($base()->where('patient_id', $patientId)->exists()) {
            throw ValidationException::withMessages(['starts_at' => 'المريض لديه موعد آخر في نفس الوقت.']);
        }
    }
}
