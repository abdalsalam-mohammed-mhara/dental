<?php

namespace App\Services;

use App\Models\InsuranceClaim;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\PaymentAllocation;
use App\Models\Service;
use App\Models\TreatmentPlanItem;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Patient billing. All arithmetic is done in integer cents (no float drift).
 *
 * - Invoice totals are computed here from items, never trusted from the client.
 * - A payment is allocated to open invoices (chosen ones, or oldest first); any remainder
 *   stays on the payment as patient credit and is applied to later invoices automatically.
 * - Voiding never deletes: an invoice's allocations are released back to credit; a voided
 *   payment's allocations are removed and the affected invoices recalculated.
 * - Every operation locks the patient row, so concurrent payments for the same patient
 *   cannot double-allocate.
 */
class BillingService
{
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit) {}

    public function createInvoice(array $data, User $actor): Invoice
    {
        return DB::transaction(function () use ($data, $actor) {
            $patient = $this->lockPatient($data['patient_id']);

            $lines = $this->withCommissionRates($this->buildLines($data['items'], $patient->id), $data['doctor_id'] ?? null);
            $subtotal = array_sum(array_column($lines, 'total_cents'));
            $discount = self::cents($data['discount'] ?? 0);
            $tax = self::cents($data['tax'] ?? 0);

            if ($discount > $subtotal) {
                throw ValidationException::withMessages(['discount' => 'الخصم أكبر من قيمة الفاتورة.']);
            }

            $invoice = new Invoice([
                'branch_id' => $data['branch_id'] ?? $actor->branch_id,
                'patient_id' => $patient->id,
                'appointment_id' => $data['appointment_id'] ?? null,
                'doctor_id' => $data['doctor_id'] ?? null,
                'issued_at' => $data['issued_at'] ?? now(),
                'due_date' => $data['due_date'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $invoice->forceFill([
                'number' => $this->numbers->next('invoice', 'INV', $data['number_date'] ?? null), // number_date: internal callers only (legacy import)
                'subtotal' => self::money($subtotal),
                'discount' => self::money($discount),
                'tax' => self::money($tax),
                'total' => self::money($subtotal - $discount + $tax),
                'paid_amount' => '0.00',
                'status' => Invoice::STATUS_UNPAID,
                'created_by' => $actor->id,
            ])->save();

            foreach ($lines as $line) {
                $planItem = $line['plan_item'];
                unset($line['total_cents'], $line['plan_item']);
                $created = $invoice->items()->create($line);
                $planItem?->forceFill(['invoice_item_id' => $created->id])->save();
            }

            if ($data['apply_credit'] ?? true) {
                $this->applyCredit($patient, collect([$invoice]));
            }
            $this->recalculate($invoice);

            $this->audit->log('invoice.created', $invoice, $invoice->number, [], $invoice->only(['patient_id', 'total', 'paid_amount', 'status']));

            return $invoice->load('items');
        });
    }

    /**
     * @param  array{patient_id:int, amount:numeric, method:string, invoice_ids?:list<int>, reference?:string, paid_at?:string, notes?:string, branch_id?:int}  $data
     */
    public function recordPayment(array $data, User $actor): Payment
    {
        return DB::transaction(function () use ($data, $actor) {
            $patient = $this->lockPatient($data['patient_id']);
            $amount = self::cents($data['amount']);
            if ($amount <= 0) {
                throw ValidationException::withMessages(['amount' => 'المبلغ يجب أن يكون أكبر من صفر.']);
            }

            $payment = new Payment([
                'branch_id' => $data['branch_id'] ?? $actor->branch_id,
                'patient_id' => $patient->id,
                'amount' => self::money($amount),
                'method' => $data['method'],
                'cash_account_id' => $data['cash_account_id'] ?? null,
                'reference' => $data['reference'] ?? null,
                'paid_at' => $data['paid_at'] ?? now(),
                'notes' => $data['notes'] ?? null,
            ]);
            $payment->forceFill([
                'number' => $this->numbers->next('receipt', 'RCT', $data['number_date'] ?? null),
                'status' => 'valid',
                'received_by' => $actor->id,
                'insurance_claim_id' => $data['insurance_claim_id'] ?? null, // internal callers only (InsuranceService)
            ])->save();

            $invoices = $this->openInvoices($patient, $data['invoice_ids'] ?? null);
            $remaining = $amount;
            foreach ($invoices as $invoice) {
                if ($remaining <= 0) {
                    break;
                }
                $take = min($remaining, $this->balanceCents($invoice));
                if ($take > 0) {
                    $payment->allocations()->create(['invoice_id' => $invoice->id, 'amount' => self::money($take)]);
                    $remaining -= $take;
                    $this->recalculate($invoice);
                }
            }

            $this->audit->log('payment.recorded', $payment, $payment->number, [], [
                'amount' => $payment->amount, 'method' => $payment->method,
                'allocated' => self::money($amount - $remaining), 'credit' => self::money($remaining),
            ]);

            return $payment->load('allocations.invoice:id,number,total,paid_amount,status');
        });
    }

    public function voidInvoice(Invoice $invoice, string $reason, User $actor): Invoice
    {
        return DB::transaction(function () use ($invoice, $reason, $actor) {
            $this->lockPatient($invoice->patient_id);
            $invoice = Invoice::lockForUpdate()->findOrFail($invoice->id);
            if ($invoice->status === Invoice::STATUS_VOID) {
                throw ValidationException::withMessages(['invoice' => 'الفاتورة ملغاة مسبقاً.']);
            }
            if (InsuranceClaim::where('invoice_id', $invoice->id)->whereIn('status', InsuranceClaim::ACTIVE)->exists()) {
                throw ValidationException::withMessages(['invoice' => 'على الفاتورة مطالبة تأمين قائمة. ألغِ المطالبة أولاً.']);
            }

            $released = $invoice->allocations()->sum('amount');
            $invoice->allocations()->delete(); // the money becomes patient credit
            $old = $invoice->only(['status', 'paid_amount']);
            $invoice->forceFill([
                'status' => Invoice::STATUS_VOID,
                'paid_amount' => '0.00',
                'void_reason' => $reason,
                'voided_at' => now(),
                'voided_by' => $actor->id,
            ])->save();

            $this->audit->log('invoice.voided', $invoice, $reason, $old, ['status' => 'void', 'released_to_credit' => self::money(self::cents($released))]);

            return $invoice;
        });
    }

    public function voidPayment(Payment $payment, string $reason, User $actor): Payment
    {
        return DB::transaction(function () use ($payment, $reason, $actor) {
            $this->lockPatient($payment->patient_id);
            $payment = Payment::lockForUpdate()->findOrFail($payment->id);
            if ($payment->status === 'void') {
                throw ValidationException::withMessages(['payment' => 'الإيصال ملغى مسبقاً.']);
            }

            $invoiceIds = $payment->allocations()->pluck('invoice_id');
            $payment->allocations()->delete();
            $payment->forceFill(['status' => 'void', 'void_reason' => $reason, 'voided_at' => now(), 'voided_by' => $actor->id])->save();

            Invoice::whereIn('id', $invoiceIds)->get()->each(fn (Invoice $i) => $this->recalculate($i));

            $this->audit->log('payment.voided', $payment, $reason, ['status' => 'valid'], ['status' => 'void', 'invoices' => $invoiceIds->all()]);

            return $payment;
        });
    }

    /** Positive balance = patient owes money; negative = patient has credit. */
    public function patientSummary(Patient $patient): array
    {
        $invoiced = self::cents(Invoice::where('patient_id', $patient->id)->where('status', '!=', Invoice::STATUS_VOID)->sum('total'));
        $paid = self::cents(Payment::where('patient_id', $patient->id)->where('status', 'valid')->sum('amount'));

        return [
            'total_invoiced' => self::money($invoiced),
            'total_paid' => self::money($paid),
            'balance' => self::money($invoiced - $paid),
            'outstanding' => self::money(max(0, $invoiced - $paid)),
            'available_credit' => self::money($this->creditCents($patient)),
            'open_invoices' => Invoice::where('patient_id', $patient->id)->whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_PARTIAL])
                ->orderBy('issued_at')->get(['id', 'number', 'issued_at', 'total', 'paid_amount', 'status']),
        ];
    }

    /** Chronological ledger: invoices are debits, payments are credits, with running balance. */
    public function statement(Patient $patient, ?string $from = null, ?string $to = null): array
    {
        $invoices = Invoice::where('patient_id', $patient->id)->where('status', '!=', Invoice::STATUS_VOID)->get(['id', 'number', 'issued_at', 'total']);
        $payments = Payment::where('patient_id', $patient->id)->where('status', 'valid')->get(['id', 'number', 'paid_at', 'amount', 'method']);

        $entries = $invoices->map(fn ($i) => ['date' => $i->issued_at, 'type' => 'invoice', 'id' => $i->id, 'number' => $i->number, 'debit' => self::cents($i->total), 'credit' => 0])
            ->concat($payments->map(fn ($p) => ['date' => $p->paid_at, 'type' => 'payment', 'id' => $p->id, 'number' => $p->number, 'method' => $p->method, 'debit' => 0, 'credit' => self::cents($p->amount)]))
            ->sortBy([['date', 'asc'], ['type', 'asc']])
            ->values();

        $running = 0;
        $opening = 0;
        $rows = [];
        foreach ($entries as $e) {
            $running += $e['debit'] - $e['credit'];
            if ($from && $e['date']->lt($from)) {
                $opening = $running;

                continue;
            }
            if ($to && $e['date']->gt(Carbon::parse($to)->endOfDay())) {
                continue;
            }
            $rows[] = [...$e, 'date' => $e['date']->toIso8601String(), 'debit' => self::money($e['debit']), 'credit' => self::money($e['credit']), 'balance' => self::money($running)];
        }

        return ['opening_balance' => self::money($opening), 'entries' => $rows, 'closing_balance' => self::money($running)];
    }

    // ------------------------------------------------------------------

    protected function lockPatient(int $id): Patient
    {
        $patient = Patient::lockForUpdate()->find($id);
        if (! $patient) {
            throw ValidationException::withMessages(['patient_id' => 'المريض غير موجود.']);
        }

        return $patient;
    }

    /** @return list<array<string, mixed>> */
    protected function buildLines(array $items, int $patientId): array
    {
        // Validated input can come back with its keys reordered (lines missing a field are added
        // later), so restore the order the user entered the lines in.
        ksort($items);
        $services = Service::whereIn('id', array_filter(array_column($items, 'service_id')))->get()->keyBy('id');
        $lines = [];

        foreach ($items as $i => $item) {
            if (! empty($item['treatment_plan_item_id'])) {
                $lines[] = $this->planLine((int) $item['treatment_plan_item_id'], $patientId, $i);

                continue;
            }
            $service = isset($item['service_id']) ? $services->get($item['service_id']) : null;
            if (isset($item['service_id']) && ! $service) {
                throw ValidationException::withMessages(["items.$i.service_id" => 'الخدمة غير موجودة.']);
            }
            $description = $item['description'] ?? $service?->name;
            if (! $description) {
                throw ValidationException::withMessages(["items.$i.description" => 'وصف البند مطلوب.']);
            }

            $qtyHundredths = (int) round(((float) ($item['quantity'] ?? 1)) * 100);
            $unit = self::cents($item['unit_price'] ?? $service?->price ?? 0);
            $gross = intdiv($qtyHundredths * $unit + 50, 100); // rounded to the cent
            $lineDiscount = self::cents($item['discount'] ?? 0);
            if ($lineDiscount > $gross) {
                throw ValidationException::withMessages(["items.$i.discount" => 'خصم البند أكبر من قيمته.']);
            }

            $lines[] = [
                'service_id' => $service?->id,
                'description' => $description,
                'quantity' => number_format($qtyHundredths / 100, 2, '.', ''),
                'unit_price' => self::money($unit),
                'discount' => self::money($lineDiscount),
                'total' => self::money($gross - $lineDiscount),
                'tooth_number' => $item['tooth_number'] ?? null,
                'total_cents' => $gross - $lineDiscount,
                'plan_item' => null,
                // Internal callers only (e.g. lab billing); the API's validated input never carries it.
                'fixed_commission_rate' => $item['fixed_commission_rate'] ?? null,
            ];
        }

        return $lines;
    }

    /**
     * Invoice line for a completed treatment-plan procedure, at the price the patient agreed
     * to. The row is locked so the same procedure cannot be billed twice concurrently.
     */
    protected function planLine(int $id, int $patientId, int $i): array
    {
        $item = TreatmentPlanItem::lockForUpdate()->with('invoiceItem.invoice:id,status')->find($id);
        if (! $item || $item->patient_id !== $patientId) {
            throw ValidationException::withMessages(["items.$i.treatment_plan_item_id" => 'الإجراء غير موجود لهذا المريض.']);
        }
        if ($item->status !== 'completed') {
            throw ValidationException::withMessages(["items.$i.treatment_plan_item_id" => 'لا يُفوتر إلا الإجراء المنفذ.']);
        }
        if (DentalService::isBilled($item)) {
            throw ValidationException::withMessages(["items.$i.treatment_plan_item_id" => 'هذا الإجراء مفوتر مسبقاً.']);
        }

        $price = self::cents($item->price);
        $discount = self::cents($item->discount);

        return [
            'service_id' => $item->service_id,
            'description' => $item->description,
            'quantity' => '1.00',
            'unit_price' => self::money($price),
            'discount' => self::money($discount),
            'total' => self::money($price - $discount),
            'tooth_number' => $item->tooth,
            'total_cents' => $price - $discount,
            'plan_item' => $item,
        ];
    }

    /**
     * Freeze each line's doctor share: the service's own rate if it has one, else the doctor's.
     * No doctor on the invoice → no commission (NULL). NULL with a doctor only exists on lines
     * billed before rates were frozen.
     */
    protected function withCommissionRates(array $lines, ?int $doctorId): array
    {
        $doctorRate = $doctorId ? User::whereKey($doctorId)->value('commission_rate') : null;
        $serviceRates = Service::withTrashed()->whereIn('id', array_filter(array_column($lines, 'service_id')))->pluck('commission_rate', 'id');

        return array_map(function (array $line) use ($doctorId, $doctorRate, $serviceRates) {
            $fixed = $line['fixed_commission_rate'] ?? null;
            unset($line['fixed_commission_rate']);
            $line['commission_rate'] = $doctorId ? ($fixed ?? $serviceRates[$line['service_id']] ?? $doctorRate ?? '0.00') : null;

            return $line;
        }, $lines);
    }

    /** Spend the patient's unallocated payment money on the given invoices (oldest payments first). */
    protected function applyCredit(Patient $patient, Collection $invoices): void
    {
        $payments = Payment::where('patient_id', $patient->id)->where('status', 'valid')->orderBy('paid_at')->orderBy('id')
            ->withSum('allocations', 'amount')->get();

        foreach ($invoices as $invoice) {
            foreach ($payments as $payment) {
                $free = self::cents($payment->amount) - self::cents($payment->allocations_sum_amount ?? 0);
                $need = $this->balanceCents($invoice);
                if ($need <= 0) {
                    break;
                }
                if ($free <= 0) {
                    continue;
                }
                $take = min($free, $need);
                $payment->allocations()->create(['invoice_id' => $invoice->id, 'amount' => self::money($take)]);
                $payment->allocations_sum_amount = self::money(self::cents($payment->allocations_sum_amount ?? 0) + $take);
                $this->recalculate($invoice);
            }
        }
    }

    protected function creditCents(Patient $patient): int
    {
        $paid = self::cents(Payment::where('patient_id', $patient->id)->where('status', 'valid')->sum('amount'));
        $allocated = self::cents(PaymentAllocation::whereIn('payment_id', Payment::where('patient_id', $patient->id)->where('status', 'valid')->select('id'))->sum('amount'));

        return $paid - $allocated;
    }

    /** @return Collection<int, Invoice> */
    protected function openInvoices(Patient $patient, ?array $ids): Collection
    {
        $query = Invoice::where('patient_id', $patient->id)->whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_PARTIAL])->lockForUpdate();

        if ($ids) {
            $found = $query->whereIn('id', $ids)->get()->keyBy('id');
            if ($found->count() !== count(array_unique($ids))) {
                throw ValidationException::withMessages(['invoice_ids' => 'بعض الفواتير غير موجودة أو مسددة أو ليست لهذا المريض.']);
            }

            return collect($ids)->unique()->map(fn ($id) => $found[$id]); // keep the order the user chose
        }

        return $query->orderBy('issued_at')->orderBy('id')->get();
    }

    protected function recalculate(Invoice $invoice): void
    {
        if ($invoice->status === Invoice::STATUS_VOID) {
            return;
        }
        $paid = self::cents($invoice->allocations()->sum('amount'));
        $total = self::cents($invoice->total);

        $invoice->forceFill([
            'paid_amount' => self::money($paid),
            'status' => $paid >= $total ? Invoice::STATUS_PAID : ($paid > 0 ? Invoice::STATUS_PARTIAL : Invoice::STATUS_UNPAID),
        ])->save();
    }

    protected function balanceCents(Invoice $invoice): int
    {
        return self::cents($invoice->total) - self::cents($invoice->allocations()->sum('amount'));
    }

    public static function cents(mixed $value): int
    {
        return (int) round(((float) $value) * 100);
    }

    public static function money(int $cents): string
    {
        return number_format($cents / 100, 2, '.', '');
    }
}
