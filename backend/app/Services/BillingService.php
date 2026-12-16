<?php

namespace App\Services;

use App\Models\InsuranceClaim;
use App\Models\InventoryItem;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\PaymentAllocation;
use App\Models\Service;
use App\Models\TreatmentPlanItem;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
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
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function createInvoice(array $data, User $actor): Invoice
    {
        return DB::transaction(function () use ($data, $actor) {
            $patient = $this->lockPatient($data['patient_id']);

            $caseRate = isset($data['commission_rate']) && ! empty($data['doctor_id']) ? self::money(self::cents($data['commission_rate'])) : null;
            $lines = $this->withCommissionRates($this->buildLines($data['items'], $patient->id), $data['doctor_id'] ?? null, $caseRate);
            $lines = $this->spreadDiscount($lines, self::cents($data['services_discount'] ?? 0), InvoiceItem::KIND_SERVICE);
            $lines = $this->spreadDiscount($lines, self::cents($data['products_discount'] ?? 0), InvoiceItem::KIND_PRODUCT);
            $subtotal = array_sum(array_column($lines, 'total_cents'));
            $discount = self::cents($data['discount'] ?? 0);

            if ($discount > $subtotal) {
                throw ValidationException::withMessages(['discount' => 'الخصم أكبر من قيمة الفاتورة.']);
            }
            $tax = $this->tax($lines, $subtotal, $discount, $data);

            $invoice = new Invoice([
                'branch_id' => $data['branch_id'] ?? null,
                'patient_id' => $patient->id,
                'appointment_id' => $data['appointment_id'] ?? null,
                'doctor_id' => $data['doctor_id'] ?? null,
                'issued_at' => $data['issued_at'] ?? now(),
                'due_date' => $data['due_date'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $invoice->forceFill([
                'number' => $this->numbers->next('invoice', 'INV', $data['number_date'] ?? null), // number_date: internal callers only (legacy import)
                'commission_rate' => $caseRate,
                'subtotal' => self::money($subtotal),
                'discount' => self::money($discount),
                'tax' => self::money($tax['services'] + $tax['products']),
                'tax_services' => self::money($tax['services']),
                'tax_rate' => $tax['rate'],
                'tax_name' => $tax['name'],
                'total' => self::money($subtotal - $discount + $tax['services'] + $tax['products']),
                'paid_amount' => '0.00',
                'status' => Invoice::STATUS_UNPAID,
                'created_by' => $actor->id,
            ])->save();

            foreach ($lines as $line) {
                $planItem = $line['plan_item'];
                $product = $line['product'] ?? null;
                unset($line['total_cents'], $line['plan_item'], $line['product']);
                $created = $invoice->items()->create($line);
                $planItem?->forceFill(['invoice_item_id' => $created->id])->save();
                // A product leaves the branch stock with the sale.
                if ($product) {
                    app(InventoryService::class)->move($product, [
                        'type' => 'sale', 'quantity' => $line['quantity'], 'patient_id' => $patient->id,
                        'invoice_id' => $invoice->id, 'reference' => $invoice->number,
                    ], $actor);
                }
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
                'branch_id' => $data['branch_id'] ?? null,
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
                'applies_to' => $data['applies_to'] ?? null, // internal callers only (reception: service | product)
            ])->save();

            $invoices = $this->openInvoices($patient, $data['invoice_ids'] ?? null);
            $remaining = $amount;
            foreach ($invoices as $invoice) {
                if ($remaining <= 0) {
                    break;
                }
                // The patient never pays what an active insurance claim still covers; the insurer's
                // own receipts (InsuranceService) may take the whole balance.
                $take = min($remaining, $payment->insurance_claim_id ? $this->balanceCents($invoice) : $this->patientBalanceCents($invoice));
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

            // Products sold on the invoice go back to stock.
            foreach ($invoice->items()->where('kind', InvoiceItem::KIND_PRODUCT)->whereNotNull('inventory_item_id')->get() as $line) {
                $product = InventoryItem::find($line->inventory_item_id);
                if ($product) {
                    app(InventoryService::class)->move($product, [
                        'type' => 'sale_return', 'quantity' => $line->quantity, 'patient_id' => $invoice->patient_id,
                        'invoice_id' => $invoice->id, 'reference' => $invoice->number, 'notes' => 'إلغاء الفاتورة: '.$reason,
                    ], $actor);
                }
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
        $open = Invoice::with('activeClaim')->where('patient_id', $patient->id)->whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_PARTIAL])
            ->orderBy('issued_at')->get(['id', 'number', 'issued_at', 'total', 'paid_amount', 'status']);
        // Money insurance claims still cover is owed by the insurer, not the patient.
        $insurance = $open->sum(fn (Invoice $i) => $i->insuranceDueCents());

        return [
            'total_invoiced' => self::money($invoiced),
            'total_paid' => self::money($paid),
            'insurance_due' => self::money($insurance),
            'balance' => self::money($invoiced - $paid - $insurance),
            'outstanding' => self::money(max(0, $invoiced - $paid - $insurance)),
            'available_credit' => self::money($this->creditCents($patient)),
            // Invoices the patient still has to pay (those waiting only for the insurer are left out).
            'open_invoices' => $open->filter(fn (Invoice $i) => $i->balanceCents() - $i->insuranceDueCents() > 0)->values()
                ->each(fn (Invoice $i) => $i->unsetRelation('activeClaim')),
        ];
    }

    /** Chronological ledger: invoices are debits, payments are credits, with running balance. */
    public function statement(Patient $patient, ?string $from = null, ?string $to = null): array
    {
        $invoices = Invoice::where('patient_id', $patient->id)->where('status', '!=', Invoice::STATUS_VOID)->get(['id', 'number', 'issued_at', 'total']);
        $payments = Payment::where('patient_id', $patient->id)->where('status', 'valid')->get(['id', 'number', 'paid_at', 'amount', 'method']);

        // The part an insurance claim still covers is credited to the patient: the insurer owes it.
        $claims = InsuranceClaim::with('invoice')->where('patient_id', $patient->id)->whereIn('status', InsuranceClaim::ACTIVE)->get();
        $entries = $invoices->map(fn ($i) => ['date' => $i->issued_at, 'type' => 'invoice', 'id' => $i->id, 'number' => $i->number, 'debit' => self::cents($i->total), 'credit' => 0])
            ->concat($claims->filter(fn ($c) => $c->invoice && $c->invoice->insuranceDueCents() > 0)->map(fn ($c) => [
                'date' => $c->created_at, 'type' => 'insurance', 'id' => $c->id, 'number' => $c->number, 'debit' => 0, 'credit' => $c->invoice->insuranceDueCents(),
            ]))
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

    /**
     * Tax in cents, treatments and products apart.
     * The organization's configured tax always wins and is computed here, after the discount
     * (an invoice-level discount lowers both kinds in proportion). Without one, a tax amount typed
     * on the invoice is accepted as before.
     *
     * @return array{services: int, products: int, rate: ?string, name: ?string}
     */
    protected function tax(array $lines, int $subtotal, int $discount, array $data): array
    {
        $products = array_sum(array_column(array_filter($lines, fn ($l) => $l['kind'] === InvoiceItem::KIND_PRODUCT), 'total_cents'));
        $setting = $this->tenant->organization()?->setting('tax');
        if (! ($setting['enabled'] ?? false) || ! ($data['auto_tax'] ?? true)) { // auto_tax: internal callers only (legacy import)
            $tax = self::cents($data['tax'] ?? 0);
            $onProducts = $subtotal > 0 ? intdiv($tax * $products + intdiv($subtotal, 2), $subtotal) : 0;

            return ['services' => $tax - $onProducts, 'products' => $onProducts, 'rate' => null, 'name' => null];
        }

        $productsDiscount = $subtotal > 0 ? intdiv($discount * $products + intdiv($subtotal, 2), $subtotal) : 0;
        $of = fn (int $base) => intdiv($base * self::cents($setting['rate']) + 5000, 10000);
        $scope = $setting['applies_to'];

        return [
            'services' => $scope === 'products' ? 0 : $of($subtotal - $products - ($discount - $productsDiscount)),
            'products' => $scope === 'services' ? 0 : $of($products - $productsDiscount),
            'rate' => self::money(self::cents($setting['rate'])),
            'name' => $setting['name'],
        ];
    }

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
            if (! empty($item['inventory_item_id'])) {
                $lines[] = $this->productLine($item, $i);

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
                'kind' => InvoiceItem::KIND_SERVICE,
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
    /**
     * A discount on one kind of line only (reception desk: services or products), spread over
     * those lines in proportion to their value. Each kind then keeps its own revenue: the
     * doctor's share is worked out on what the services earned, and product profit on what the
     * products were really sold for.
     */
    protected function spreadDiscount(array $lines, int $discount, string $kind): array
    {
        if ($discount <= 0) {
            return $lines;
        }
        $services = array_keys(array_filter($lines, fn ($l) => $l['kind'] === $kind && $l['total_cents'] > 0));
        $base = array_sum(array_map(fn ($k) => $lines[$k]['total_cents'], $services));
        if ($discount > $base) {
            $field = $kind === InvoiceItem::KIND_PRODUCT ? 'products_discount' : 'services_discount';
            $label = $kind === InvoiceItem::KIND_PRODUCT ? 'خصم المواد أكبر من قيمة المواد' : 'خصم الخدمات أكبر من قيمة الخدمات';
            throw ValidationException::withMessages([$field => $label.' ('.self::money($base).').']);
        }
        $shares = array_map(fn ($k) => intdiv($discount * $lines[$k]['total_cents'], $base), $services);
        $left = $discount - array_sum($shares);
        // The rounding cents go to the lines that still have room, so the whole discount is used.
        foreach ($services as $n => $k) {
            $extra = min($left, $lines[$k]['total_cents'] - $shares[$n]);
            $shares[$n] += $extra;
            $left -= $extra;
        }
        foreach ($services as $n => $k) {
            $lines[$k]['discount'] = self::money(self::cents($lines[$k]['discount']) + $shares[$n]);
            $lines[$k]['total_cents'] -= $shares[$n];
            $lines[$k]['total'] = self::money($lines[$k]['total_cents']);
        }

        return $lines;
    }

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
            'kind' => InvoiceItem::KIND_SERVICE,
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
     * A retail product sold from the current branch's stock, at its sell price. The doctor never
     * earns a share on it; its cost at sale is kept for the products profit report.
     */
    protected function productLine(array $item, int $i): array
    {
        $product = InventoryItem::lockForUpdate()->find($item['inventory_item_id']);
        if (! $product || ! $product->is_product || ! $product->is_active) {
            throw ValidationException::withMessages(["items.$i.inventory_item_id" => 'المنتج غير موجود في هذا الفرع أو غير متاح للبيع.']);
        }
        $qtyHundredths = (int) round(((float) ($item['quantity'] ?? 1)) * 100);
        if ($qtyHundredths > InventoryService::hundredths($product->quantity)) {
            throw ValidationException::withMessages(["items.$i.quantity" => "الكمية المتوفرة من {$product->name} هي ".InventoryService::fmt(InventoryService::hundredths($product->quantity)).' فقط.']);
        }
        if ($product->expires_on && $product->expires_on->isPast() && ! $product->expires_on->isToday()) {
            throw ValidationException::withMessages(["items.$i.inventory_item_id" => "المنتج {$product->name} منتهي الصلاحية."]);
        }
        $unit = self::cents($item['unit_price'] ?? $product->sell_price ?? 0);
        $gross = intdiv($qtyHundredths * $unit + 50, 100);
        $lineDiscount = self::cents($item['discount'] ?? 0);
        if ($lineDiscount > $gross) {
            throw ValidationException::withMessages(["items.$i.discount" => 'خصم البند أكبر من قيمته.']);
        }

        return [
            'kind' => InvoiceItem::KIND_PRODUCT,
            'service_id' => null,
            'inventory_item_id' => $product->id,
            'description' => $item['description'] ?? $product->name,
            'quantity' => InventoryService::fmt($qtyHundredths),
            'unit_price' => self::money($unit),
            'unit_cost' => $product->average_cost,
            'discount' => self::money($lineDiscount),
            'total' => self::money($gross - $lineDiscount),
            'tooth_number' => null,
            'total_cents' => $gross - $lineDiscount,
            'plan_item' => null,
            'product' => $product,
            'fixed_commission_rate' => '0.00',
        ];
    }

    /**
     * Freeze each line's doctor share.
     * - Case rate (chosen on the invoice, 35–70 %): every service line; products always 0.
     * - Internal callers without a case rate keep the old rule: fixed rate, else the service's,
     *   else the doctor's default.
     * No doctor on the invoice → no commission (NULL).
     */
    protected function withCommissionRates(array $lines, ?int $doctorId, ?string $caseRate = null): array
    {
        $doctorRate = $doctorId ? User::whereKey($doctorId)->value('commission_rate') : null;
        $serviceRates = Service::withTrashed()->whereIn('id', array_filter(array_column($lines, 'service_id')))->pluck('commission_rate', 'id');

        return array_map(function (array $line) use ($doctorId, $doctorRate, $serviceRates, $caseRate) {
            $fixed = $line['fixed_commission_rate'] ?? null;
            unset($line['fixed_commission_rate']);
            $line['commission_rate'] = $doctorId ? ($fixed ?? $caseRate ?? $serviceRates[$line['service_id']] ?? $doctorRate ?? '0.00') : null;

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
                $need = $this->patientBalanceCents($invoice);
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

    /** What the patient still owes on the invoice: the balance less the insurance claim's part. */
    public function patientBalanceCents(Invoice $invoice): int
    {
        return max(0, $this->balanceCents($invoice) - $invoice->insuranceDueCents());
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
