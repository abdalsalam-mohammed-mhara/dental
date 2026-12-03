<?php

namespace App\Services;

use App\Models\Admission;
use App\Models\AdmissionEvent;
use App\Models\Bed;
use App\Models\Invoice;
use App\Models\NursingNote;
use App\Models\Patient;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Inpatient stays: admit → transfer(s) → discharge, then bill the stay.
 *
 * - A patient has at most one open stay and a bed at most one occupant (checked under row locks).
 * - Every bed change is an AdmissionEvent, so the stay is billed per ward segment at each ward's
 *   daily rate: a segment is charged for the calendar days it spans (at least one day per stay).
 * - Nursing notes are append-only and only while the patient is admitted.
 */
class InpatientService
{
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit, protected BillingService $billing) {}

    public function admit(Patient $patient, array $data, User $actor): Admission
    {
        return DB::transaction(function () use ($patient, $data, $actor) {
            Patient::whereKey($patient->id)->lockForUpdate()->first();
            if (Admission::where('patient_id', $patient->id)->where('status', 'admitted')->exists()) {
                throw ValidationException::withMessages(['patient_id' => 'المريض مقيم حالياً.']);
            }
            $bed = $this->freeBed($data['bed_id']);
            $at = isset($data['admitted_at']) ? Carbon::parse($data['admitted_at']) : now();

            $admission = new Admission([
                'branch_id' => $bed->ward->branch_id ?? $actor->branch_id,
                'patient_id' => $patient->id,
                'doctor_id' => $data['doctor_id'] ?? null,
                'reason' => $data['reason'] ?? null,
                'diagnosis' => $data['diagnosis'] ?? null,
            ]);
            $admission->forceFill([
                'number' => $this->numbers->next('admission', 'ADM'),
                'status' => 'admitted',
                'bed_id' => $bed->id,
                'admitted_at' => $at,
                'created_by' => $actor->id,
            ])->save();
            $admission->events()->create(['type' => 'admit', 'to_bed_id' => $bed->id, 'occurred_at' => $at, 'user_id' => $actor->id]);
            $this->audit->log('admission.created', $admission, $admission->number, [], ['patient_id' => $patient->id, 'bed' => $bed->code]);

            return $admission;
        });
    }

    public function transfer(Admission $admission, int $bedId, ?string $note, User $actor): Admission
    {
        return $this->open($admission, function (Admission $admission) use ($bedId, $note, $actor) {
            if ($admission->bed_id === $bedId) {
                throw ValidationException::withMessages(['bed_id' => 'المريض على هذا السرير.']);
            }
            $bed = $this->freeBed($bedId);
            $admission->events()->create(['type' => 'transfer', 'from_bed_id' => $admission->bed_id, 'to_bed_id' => $bed->id, 'note' => $note, 'occurred_at' => now(), 'user_id' => $actor->id]);
            $admission->forceFill(['bed_id' => $bed->id])->save();
            $this->audit->log('admission.transferred', $admission, $admission->number, [], ['bed' => $bed->code]);

            return $admission;
        });
    }

    public function discharge(Admission $admission, array $data, User $actor): Admission
    {
        return $this->open($admission, function (Admission $admission) use ($data, $actor) {
            $at = isset($data['discharged_at']) ? Carbon::parse($data['discharged_at']) : now();
            if ($at->lt($admission->admitted_at)) {
                throw ValidationException::withMessages(['discharged_at' => 'تاريخ الخروج قبل تاريخ الدخول.']);
            }
            $admission->forceFill([
                'status' => 'discharged',
                'discharged_at' => $at,
                'discharge_summary' => $data['discharge_summary'] ?? null,
                'discharge_type' => $data['discharge_type'] ?? 'home',
            ])->save();
            $admission->events()->create(['type' => 'discharge', 'from_bed_id' => $admission->bed_id, 'occurred_at' => $at, 'user_id' => $actor->id]);
            $this->audit->log('admission.discharged', $admission, $admission->number);

            return $admission;
        });
    }

    public function cancel(Admission $admission, string $reason, User $actor): Admission
    {
        return $this->open($admission, function (Admission $admission) use ($reason, $actor) {
            if ($admission->notes()->exists()) {
                throw ValidationException::withMessages(['admission' => 'للإقامة ملاحظات تمريض؛ سجّل خروج المريض بدلاً من الإلغاء.']);
            }
            $admission->forceFill(['status' => 'cancelled', 'discharge_summary' => $reason])->save();
            $admission->events()->create(['type' => 'discharge', 'from_bed_id' => $admission->bed_id, 'note' => 'إلغاء: '.$reason, 'occurred_at' => now(), 'user_id' => $actor->id]);
            $this->audit->log('admission.cancelled', $admission, $reason);

            return $admission;
        });
    }

    public function addNote(Admission $admission, array $data, User $actor): NursingNote
    {
        return $this->open($admission, function (Admission $admission) use ($data, $actor) {
            $note = new NursingNote([...$data, 'recorded_at' => $data['recorded_at'] ?? now()]);
            $note->forceFill(['admission_id' => $admission->id, 'user_id' => $actor->id])->save();

            return $note;
        });
    }

    /** @return list<array{ward:string, from:string, to:string, days:int, rate:string, total:string}> */
    public function staySegments(Admission $admission): array
    {
        $tz = $admission->organization?->timezone ?: config('app.timezone');
        $events = $admission->events()->with('toBed.ward')->get();
        $end = $admission->discharged_at ?? now();
        $segments = [];
        foreach ($events as $i => $e) {
            if (! $e->to_bed_id) {
                continue;
            }
            $next = $events->slice($i + 1)->first();
            $to = $next?->occurred_at ?? $end;
            $days = $this->days($e->occurred_at, $to, $tz);
            $rate = BillingService::cents($e->toBed?->ward?->daily_rate ?? 0);
            $segments[] = [
                'ward' => $e->toBed?->ward?->name ?? '—', 'bed' => $e->toBed?->code,
                'from' => $e->occurred_at->toIso8601String(), 'to' => $to->toIso8601String(),
                'days' => $days, 'rate' => BillingService::money($rate), 'total' => BillingService::money($days * $rate),
            ];
        }
        // A stay is charged at least one day even when admitted and discharged the same day.
        if ($segments && array_sum(array_column($segments, 'days')) === 0) {
            $last = array_key_last($segments);
            $segments[$last]['days'] = 1;
            $segments[$last]['total'] = $segments[$last]['rate'];
        }

        return $segments;
    }

    public function bill(Admission $admission, User $actor): Invoice
    {
        return DB::transaction(function () use ($admission, $actor) {
            $admission = Admission::lockForUpdate()->findOrFail($admission->id);
            if ($admission->status !== 'discharged') {
                throw ValidationException::withMessages(['status' => 'تُفوتر الإقامة بعد تسجيل الخروج.']);
            }
            if ($admission->invoice_id && Invoice::whereKey($admission->invoice_id)->where('status', '!=', Invoice::STATUS_VOID)->exists()) {
                throw ValidationException::withMessages(['admission' => 'الإقامة مفوترة مسبقاً.']);
            }
            $lines = collect($this->staySegments($admission))->filter(fn ($s) => $s['days'] > 0 && BillingService::cents($s['rate']) > 0)
                ->map(fn ($s) => ['description' => 'إقامة: '.$s['ward'], 'quantity' => $s['days'], 'unit_price' => $s['rate'], 'fixed_commission_rate' => '0.00'])->values()->all();
            if (! $lines) {
                throw ValidationException::withMessages(['admission' => 'لا توجد رسوم إقامة (سعر اليوم للأقسام صفر).']);
            }
            $invoice = $this->billing->createInvoice([
                'patient_id' => $admission->patient_id,
                'doctor_id' => $admission->doctor_id,
                'branch_id' => $admission->branch_id,
                'notes' => 'إقامة '.$admission->number,
                'items' => $lines,
            ], $actor);
            $admission->forceFill(['invoice_id' => $invoice->id])->save();
            $this->audit->log('admission.billed', $admission, $invoice->number);

            return $invoice;
        });
    }

    // ------------------------------------------------------------------

    protected function freeBed(int $bedId): Bed
    {
        $bed = Bed::with('ward')->lockForUpdate()->find($bedId);
        if (! $bed || ! $bed->is_active || ! $bed->ward?->is_active) {
            throw ValidationException::withMessages(['bed_id' => 'السرير غير موجود أو غير متاح.']);
        }
        if (Admission::where('bed_id', $bed->id)->where('status', 'admitted')->exists()) {
            throw ValidationException::withMessages(['bed_id' => 'السرير مشغول.']);
        }

        return $bed;
    }

    protected function open(Admission $admission, callable $fn)
    {
        return DB::transaction(function () use ($admission, $fn) {
            $admission = Admission::lockForUpdate()->findOrFail($admission->id);
            if ($admission->status !== 'admitted') {
                throw ValidationException::withMessages(['status' => 'المريض غير مقيم حالياً.']);
            }

            return $fn($admission);
        });
    }

    protected function days(CarbonInterface $from, CarbonInterface $to, string $tz): int
    {
        return (int) Carbon::parse($from)->setTimezone($tz)->startOfDay()->diffInDays(Carbon::parse($to)->setTimezone($tz)->startOfDay());
    }
}
