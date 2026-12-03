<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Patient;
use App\Models\TherapyCourse;
use App\Models\TherapySession;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Physiotherapy plans and aesthetic packages: a course of N sessions.
 *
 * - Sessions are numbered in order; a course cannot exceed its planned sessions and completes
 *   itself when the last one is recorded. A wrong session is voided (kept, with a reason) and the
 *   course reopens if needed.
 * - The package price is billed once with the therapist as the invoice doctor (commission rules
 *   apply as for any service); billing again needs the previous invoice voided.
 */
class TherapyService
{
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit, protected BillingService $billing) {}

    public function create(string $kind, Patient $patient, array $data, User $actor): TherapyCourse
    {
        return DB::transaction(function () use ($kind, $patient, $data, $actor) {
            $course = new TherapyCourse([...$data, 'patient_id' => $patient->id, 'branch_id' => $data['branch_id'] ?? $actor->branch_id]);
            $course->forceFill([
                'kind' => $kind,
                'number' => $this->numbers->next("therapy_{$kind}", $kind === 'physio' ? 'PT' : 'AES'),
                'status' => 'active',
                'created_by' => $actor->id,
            ])->save();
            $this->audit->log('therapy_course.created', $course, $course->number, [], ['kind' => $kind, 'patient_id' => $patient->id, 'sessions' => $course->total_sessions]);

            return $course;
        });
    }

    public function recordSession(TherapyCourse $course, array $data, User $actor): TherapySession
    {
        return $this->locked($course, function (TherapyCourse $course) use ($data, $actor) {
            if ($course->status !== 'active') {
                throw ValidationException::withMessages(['status' => 'الخطة مكتملة أو ملغاة.']);
            }
            $done = $course->sessions()->where('status', 'done')->count();
            if ($done >= $course->total_sessions) {
                throw ValidationException::withMessages(['status' => 'اكتمل عدد الجلسات المخطط.']);
            }
            $session = new TherapySession([...$data, 'performed_at' => $data['performed_at'] ?? now()]);
            $session->forceFill([
                'therapy_course_id' => $course->id,
                'session_no' => ($course->sessions()->max('session_no') ?? 0) + 1,
                'performed_by' => $actor->id,
                'status' => 'done',
            ])->save();
            if ($done + 1 >= $course->total_sessions) {
                $course->forceFill(['status' => 'completed', 'closed_at' => now()])->save();
            }
            $this->audit->log('therapy_session.recorded', $course, $course->number.' #'.$session->session_no);

            return $session;
        });
    }

    public function voidSession(TherapyCourse $course, TherapySession $session, string $reason, User $actor): void
    {
        $this->locked($course, function (TherapyCourse $course) use ($session, $reason, $actor) {
            $session = TherapySession::where('therapy_course_id', $course->id)->lockForUpdate()->findOrFail($session->id);
            if ($session->status === 'void') {
                throw ValidationException::withMessages(['session' => 'الجلسة ملغاة مسبقاً.']);
            }
            if ($course->status === 'cancelled') {
                throw ValidationException::withMessages(['status' => 'الخطة ملغاة.']);
            }
            $session->forceFill(['status' => 'void', 'void_reason' => $reason, 'voided_at' => now(), 'voided_by' => $actor->id])->save();
            if ($course->status === 'completed') {
                $course->forceFill(['status' => 'active', 'closed_at' => null])->save();
            }
            $this->audit->log('therapy_session.voided', $course, $reason, [], ['session_no' => $session->session_no]);
        });
    }

    public function cancel(TherapyCourse $course, string $reason): TherapyCourse
    {
        return $this->locked($course, function (TherapyCourse $course) use ($reason) {
            if ($course->status !== 'active') {
                throw ValidationException::withMessages(['status' => 'لا تُلغى خطة مكتملة أو ملغاة.']);
            }
            if ($this->billed($course)) {
                throw ValidationException::withMessages(['course' => 'الخطة مفوترة. ألغِ الفاتورة أولاً.']);
            }
            $course->forceFill(['status' => 'cancelled', 'cancel_reason' => $reason, 'closed_at' => now()])->save();
            $this->audit->log('therapy_course.cancelled', $course, $reason);

            return $course;
        });
    }

    public function bill(TherapyCourse $course, User $actor): Invoice
    {
        return $this->locked($course, function (TherapyCourse $course) use ($actor) {
            if ($course->status === 'cancelled') {
                throw ValidationException::withMessages(['status' => 'لا تُفوتر خطة ملغاة.']);
            }
            if ($this->billed($course)) {
                throw ValidationException::withMessages(['course' => 'الخطة مفوترة مسبقاً.']);
            }
            if (BillingService::cents($course->price) <= 0) {
                throw ValidationException::withMessages(['price' => 'حدد سعر الباقة أولاً.']);
            }
            $invoice = $this->billing->createInvoice([
                'patient_id' => $course->patient_id,
                'doctor_id' => $course->therapist_id,
                'branch_id' => $course->branch_id,
                'notes' => $course->number,
                'items' => [array_filter([
                    'service_id' => $course->service_id,
                    'description' => $course->title.' ('.$course->total_sessions.' جلسات)',
                    'unit_price' => $course->price,
                ], fn ($v) => $v !== null)],
            ], $actor);
            $course->forceFill(['invoice_id' => $invoice->id])->save();
            $this->audit->log('therapy_course.billed', $course, $invoice->number);

            return $invoice;
        });
    }

    protected function billed(TherapyCourse $course): bool
    {
        return $course->invoice_id && Invoice::whereKey($course->invoice_id)->where('status', '!=', Invoice::STATUS_VOID)->exists();
    }

    protected function locked(TherapyCourse $course, callable $fn)
    {
        return DB::transaction(fn () => $fn(TherapyCourse::lockForUpdate()->findOrFail($course->id)));
    }
}
