<?php

namespace App\Services;

use App\Models\InsuranceClaim;
use App\Models\Invoice;
use App\Models\PatientInsurance;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Insurance claims: draft → submitted → approved (fully or partly) / rejected, or cancelled.
 *
 * - One active claim per invoice; the claimed amount defaults to the policy coverage of the invoice
 *   total and never exceeds what the patient still owes on it, nor the policy's remaining annual limit.
 * - The insurer's money is recorded as a receipt (method "insurance") allocated to the claim's invoice,
 *   capped at both the approved amount still unpaid and the invoice balance, so it never becomes patient credit.
 * - A claim with valid insurer receipts cannot be cancelled; an invoice with an active claim cannot be voided.
 */
class InsuranceService
{
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit, protected BillingService $billing) {}

    public function create(Invoice $invoice, PatientInsurance $policy, array $data, User $actor): InsuranceClaim
    {
        return DB::transaction(function () use ($invoice, $policy, $data, $actor) {
            $invoice = Invoice::lockForUpdate()->findOrFail($invoice->id);
            if ($invoice->status === Invoice::STATUS_VOID) {
                throw ValidationException::withMessages(['invoice_id' => 'لا تُطالب بفاتورة ملغاة.']);
            }
            if ($policy->patient_id !== $invoice->patient_id) {
                throw ValidationException::withMessages(['patient_insurance_id' => 'البوليصة ليست لمريض هذه الفاتورة.']);
            }
            if (! $policy->isValidOn($invoice->issued_at ?? now())) {
                throw ValidationException::withMessages(['patient_insurance_id' => 'البوليصة غير سارية في تاريخ الفاتورة.']);
            }
            if (InsuranceClaim::where('invoice_id', $invoice->id)->whereIn('status', InsuranceClaim::ACTIVE)->lockForUpdate()->exists()) {
                throw ValidationException::withMessages(['invoice_id' => 'على هذه الفاتورة مطالبة قائمة.']);
            }

            $balance = BillingService::cents($invoice->total) - BillingService::cents($invoice->paid_amount);
            $suggested = intdiv(BillingService::cents($invoice->total) * (int) round(((float) $policy->effectiveCoverage()) * 100) + 5000, 10000);
            $amount = isset($data['claimed_amount']) ? BillingService::cents($data['claimed_amount']) : min($suggested, $balance);
            if ($amount <= 0) {
                throw ValidationException::withMessages(['claimed_amount' => 'لا يوجد مبلغ للمطالبة؛ الفاتورة مسددة.']);
            }
            if ($amount > $balance) {
                throw ValidationException::withMessages(['claimed_amount' => 'المبلغ أكبر من المتبقي على الفاتورة ('.BillingService::money($balance).').']);
            }
            if ($policy->annual_limit !== null) {
                $left = BillingService::cents($policy->annual_limit) - $this->usedThisYear($policy, $invoice);
                if ($amount > $left) {
                    throw ValidationException::withMessages(['claimed_amount' => 'يتجاوز السقف السنوي المتبقي للبوليصة ('.BillingService::money(max(0, $left)).').']);
                }
            }

            $claim = new InsuranceClaim(['notes' => $data['notes'] ?? null]);
            $claim->forceFill([
                'branch_id' => $invoice->branch_id,
                'insurance_company_id' => $policy->insurance_company_id,
                'patient_insurance_id' => $policy->id,
                'patient_id' => $invoice->patient_id,
                'invoice_id' => $invoice->id,
                'number' => $this->numbers->next('insurance_claim', 'CLM'),
                'status' => 'draft',
                'claimed_amount' => BillingService::money($amount),
                'created_by' => $actor->id,
            ])->save();
            $this->audit->log('insurance_claim.created', $claim, $claim->number, [], ['invoice' => $invoice->number, 'amount' => $claim->claimed_amount]);

            return $claim;
        });
    }

    public function submit(InsuranceClaim $claim, ?string $reference): InsuranceClaim
    {
        return $this->locked($claim, function (InsuranceClaim $claim) use ($reference) {
            $this->expect($claim, ['draft'], 'المطالبة أُرسلت مسبقاً أو مغلقة.');
            $claim->forceFill(['status' => 'submitted', 'submitted_at' => now(), 'insurer_reference' => $reference ?: $claim->insurer_reference])->save();
            $this->audit->log('insurance_claim.submitted', $claim, $claim->number);

            return $claim;
        });
    }

    /** Insurer's answer: approved amount (0 = rejected). */
    public function respond(InsuranceClaim $claim, array $data): InsuranceClaim
    {
        return $this->locked($claim, function (InsuranceClaim $claim) use ($data) {
            $this->expect($claim, ['submitted'], 'سجّل الرد بعد إرسال المطالبة.');
            $approved = BillingService::cents($data['approved_amount']);
            if ($approved < 0 || $approved > BillingService::cents($claim->claimed_amount)) {
                throw ValidationException::withMessages(['approved_amount' => 'المبلغ المعتمد بين صفر والمبلغ المطالب به.']);
            }
            $claim->forceFill([
                'status' => $approved === 0 ? 'rejected' : 'approved',
                'approved_amount' => BillingService::money($approved),
                'responded_at' => now(),
                'response_notes' => $data['response_notes'] ?? null,
                'insurer_reference' => ($data['insurer_reference'] ?? null) ?: $claim->insurer_reference,
            ])->save();
            $this->audit->log('insurance_claim.responded', $claim, $claim->number, [], ['status' => $claim->status, 'approved' => $claim->approved_amount]);

            return $claim;
        });
    }

    public function recordPayment(InsuranceClaim $claim, array $data, User $actor): Payment
    {
        return DB::transaction(function () use ($claim, $data, $actor) {
            $claim = InsuranceClaim::lockForUpdate()->findOrFail($claim->id);
            $this->expect($claim, ['approved'], 'تُسجَّل دفعات شركة التأمين على المطالبات المعتمدة فقط.');
            $invoice = Invoice::findOrFail($claim->invoice_id);
            $amount = BillingService::cents($data['amount']);
            $payable = min($this->outstandingCents($claim), BillingService::cents($invoice->total) - BillingService::cents($invoice->paid_amount));
            if ($amount <= 0 || $amount > $payable) {
                throw ValidationException::withMessages(['amount' => 'المبلغ يجب أن يكون بين 0 و '.BillingService::money(max(0, $payable)).'.']);
            }

            return $this->billing->recordPayment([
                'patient_id' => $claim->patient_id,
                'amount' => BillingService::money($amount),
                'method' => 'insurance',
                'invoice_ids' => [$invoice->id],
                'cash_account_id' => $data['cash_account_id'] ?? null,
                'reference' => $data['reference'] ?? $claim->insurer_reference,
                'paid_at' => $data['paid_at'] ?? now(),
                'notes' => 'مطالبة تأمين '.$claim->number,
                'branch_id' => $claim->branch_id,
                'insurance_claim_id' => $claim->id,
            ], $actor);
        });
    }

    /**
     * "Paid" in one step: a draft or submitted claim is sent and approved (for the claimed amount,
     * or approved_amount when given), then the insurer's receipt is recorded for what is left.
     */
    public function settle(InsuranceClaim $claim, array $data, User $actor): InsuranceClaim
    {
        return DB::transaction(function () use ($claim, $data, $actor) {
            $claim = InsuranceClaim::lockForUpdate()->findOrFail($claim->id);
            $this->expect($claim, InsuranceClaim::ACTIVE, 'المطالبة مغلقة.');
            if ($claim->status === 'draft') {
                $claim = $this->submit($claim, $data['reference'] ?? null);
            }
            if ($claim->status === 'submitted') {
                $claim = $this->respond($claim, ['approved_amount' => $data['approved_amount'] ?? $claim->claimed_amount, 'insurer_reference' => $data['reference'] ?? null]);
            }
            if ($claim->status === 'approved') {
                $invoice = Invoice::findOrFail($claim->invoice_id);
                $payable = min($this->outstandingCents($claim), BillingService::cents($invoice->total) - BillingService::cents($invoice->paid_amount));
                if ($payable <= 0) {
                    throw ValidationException::withMessages(['status' => 'المطالبة مسددة بالكامل.']);
                }
                $this->recordPayment($claim, [...$data, 'amount' => BillingService::money($payable)], $actor);
            }

            return $claim->fresh();
        });
    }

    /** Back to "not paid": the insurer's receipts on the claim are voided; the amount is due from the insurer again. */
    public function unsettle(InsuranceClaim $claim, string $reason, User $actor): InsuranceClaim
    {
        return DB::transaction(function () use ($claim, $reason, $actor) {
            $claim = InsuranceClaim::lockForUpdate()->findOrFail($claim->id);
            $receipts = Payment::where('insurance_claim_id', $claim->id)->where('status', 'valid')->get();
            if ($receipts->isEmpty()) {
                throw ValidationException::withMessages(['status' => 'لا توجد دفعات من شركة التأمين على هذه المطالبة.']);
            }
            $receipts->each(fn (Payment $p) => $this->billing->voidPayment($p, $reason, $actor));
            $this->audit->log('insurance_claim.unsettled', $claim, $reason);

            return $claim->fresh();
        });
    }

    public function cancel(InsuranceClaim $claim, string $reason): InsuranceClaim
    {
        return $this->locked($claim, function (InsuranceClaim $claim) use ($reason) {
            $this->expect($claim, InsuranceClaim::ACTIVE, 'المطالبة مغلقة.');
            if (Payment::where('insurance_claim_id', $claim->id)->where('status', 'valid')->exists()) {
                throw ValidationException::withMessages(['claim' => 'على المطالبة دفعات من شركة التأمين. ألغِ الإيصالات أولاً.']);
            }
            $claim->forceFill(['status' => 'cancelled', 'cancelled_at' => now(), 'cancel_reason' => $reason])->save();
            $this->audit->log('insurance_claim.cancelled', $claim, $reason);

            return $claim;
        });
    }

    public function paidCents(InsuranceClaim $claim): int
    {
        return BillingService::cents(Payment::where('insurance_claim_id', $claim->id)->where('status', 'valid')->sum('amount'));
    }

    /** Approved money the insurer still owes on the claim. */
    public function outstandingCents(InsuranceClaim $claim): int
    {
        return $claim->status === 'approved' ? max(0, BillingService::cents($claim->approved_amount) - $this->paidCents($claim)) : 0;
    }

    /** Amount claimed (or approved, once answered) on the policy in the invoice's calendar year. */
    protected function usedThisYear(PatientInsurance $policy, Invoice $invoice): int
    {
        $year = ($invoice->issued_at ?? now())->year;
        $claims = InsuranceClaim::where('patient_insurance_id', $policy->id)->whereIn('status', ['draft', 'submitted', 'approved'])
            ->whereHas('invoice', fn ($q) => $q->whereYear('issued_at', $year))->get(['status', 'claimed_amount', 'approved_amount']);

        return $claims->sum(fn ($c) => BillingService::cents($c->status === 'approved' ? $c->approved_amount : $c->claimed_amount));
    }

    protected function locked(InsuranceClaim $claim, callable $fn)
    {
        return DB::transaction(fn () => $fn(InsuranceClaim::lockForUpdate()->findOrFail($claim->id)));
    }

    protected function expect(InsuranceClaim $claim, array $statuses, string $message): void
    {
        if (! in_array($claim->status, $statuses, true)) {
            throw ValidationException::withMessages(['status' => $message]);
        }
    }
}
