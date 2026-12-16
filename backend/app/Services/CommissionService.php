<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\PaymentAllocation;
use App\Models\Service;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;

/**
 * Doctor commissions, earned on money collected (as the previous system did).
 *
 * - Each payment allocation to a non-void invoice that has a doctor counts once, on the day the
 *   money reached that invoice: the later of the receipt date and the allocation date (credit
 *   applied to a later invoice counts when it is applied).
 * - Tax is not shared. The rest of the allocation is split over the invoice lines in proportion to
 *   their totals, and each line pays its own frozen rate (invoice_items.commission_rate). Lines
 *   billed before rates were frozen use the current service rate, else the doctor's rate.
 * - Voiding a receipt or an invoice removes its allocations, so the commission disappears with it.
 * - The rate is chosen per case on the invoice (35–70 %). Retail products on the invoice are not
 *   part of the doctor's base and never pay a share.
 * - A receipt the desk took for the materials only (applies_to = product) pays no share; one taken
 *   for the treatments only (applies_to = service) is spread over the treatment lines alone.
 */
class CommissionService
{
    public function __construct(protected TenantContext $tenant) {}

    public function report(string $from, string $to, ?int $doctorId = null): array
    {
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $start = CarbonImmutable::parse($from, $tz)->startOfDay()->utc();
        $end = CarbonImmutable::parse($to, $tz)->endOfDay()->utc();

        $allocations = PaymentAllocation::query()
            ->join('payments', 'payments.id', '=', 'payment_allocations.payment_id')
            ->join('invoices', 'invoices.id', '=', 'payment_allocations.invoice_id')
            ->where('payments.organization_id', $this->tenant->id())
            ->where('payments.status', 'valid')
            ->where('invoices.status', '!=', Invoice::STATUS_VOID)
            ->whereNotNull('invoices.doctor_id')
            ->when($doctorId, fn ($q) => $q->where('invoices.doctor_id', $doctorId))
            ->where(fn ($q) => $q->where('payment_allocations.created_at', '>=', $start)->orWhere('payments.paid_at', '>=', $start))
            ->where('payment_allocations.created_at', '<=', $end)
            ->where('payments.paid_at', '<=', $end)
            ->get(['payment_allocations.id', 'payment_allocations.invoice_id', 'payment_allocations.amount', 'payment_allocations.created_at as allocated_at', 'payments.paid_at', 'payments.number as receipt_number', 'payments.applies_to']);

        $invoices = Invoice::with(['items:id,invoice_id,kind,service_id,description,total,commission_rate', 'patient:id,first_name,last_name,file_number'])
            ->whereIn('id', $allocations->pluck('invoice_id')->unique())
            ->get(['id', 'number', 'doctor_id', 'patient_id', 'issued_at', 'subtotal', 'discount', 'tax', 'tax_services', 'total'])
            ->keyBy('id');
        $doctors = User::whereIn('id', $invoices->pluck('doctor_id')->unique())->get(['id', 'name', 'commission_rate'])->keyBy('id');
        $serviceRates = Service::withTrashed()->whereIn('id', $invoices->flatMap->items->pluck('service_id')->filter()->unique())->pluck('commission_rate', 'id');

        $byDoctor = [];
        $lines = [];
        foreach ($allocations as $a) {
            $invoice = $invoices[$a->invoice_id];
            $doctor = $doctors[$invoice->doctor_id] ?? null;
            [$base, $commission] = $this->share($invoice, BillingService::cents($a->amount), $serviceRates, $doctor?->commission_rate, $a->applies_to);
            $date = CarbonImmutable::parse(max((string) $a->paid_at, (string) $a->allocated_at), 'UTC')->setTimezone($tz)->toDateString();

            $d = &$byDoctor[$invoice->doctor_id];
            $d ??= ['doctor_id' => $invoice->doctor_id, 'name' => $doctor?->name, 'rate' => $doctor?->commission_rate, 'collected' => 0, 'base' => 0, 'commission' => 0, 'invoices' => []];
            $d['collected'] += BillingService::cents($a->amount);
            $d['base'] += $base;
            $d['commission'] += $commission;
            $d['invoices'][$invoice->id] = true;
            unset($d);

            if ($doctorId) {
                $lines[] = [
                    'date' => $date,
                    'receipt_number' => $a->receipt_number,
                    'invoice_id' => $invoice->id,
                    'invoice_number' => $invoice->number,
                    'patient' => trim(($invoice->patient?->first_name ?? '').' '.($invoice->patient?->last_name ?? '')),
                    'collected' => BillingService::money(BillingService::cents($a->amount)),
                    'base' => BillingService::money($base),
                    'commission' => BillingService::money($commission),
                ];
            }
        }

        $rows = collect($byDoctor)->map(fn ($d) => [
            ...$d,
            'invoice_count' => count($d['invoices']),
            'invoices' => null,
            'collected' => BillingService::money($d['collected']),
            'base' => BillingService::money($d['base']),
            'commission' => BillingService::money($d['commission']),
        ])->map(fn ($d) => collect($d)->except('invoices')->all())->sortByDesc(fn ($d) => BillingService::cents($d['commission']))->values();

        return [
            'period' => ['from' => CarbonImmutable::parse($from)->toDateString(), 'to' => CarbonImmutable::parse($to)->toDateString(), 'timezone' => $tz],
            'doctors' => $rows,
            'total_commission' => BillingService::money($rows->sum(fn ($d) => BillingService::cents($d['commission']))),
            'lines' => $doctorId ? collect($lines)->sortBy('date')->values() : null,
        ];
    }

    /**
     * Share of one allocation: [commission base in cents, commission in cents].
     *
     * @return array{int, int}
     */
    public function share(Invoice $invoice, int $amount, $serviceRates, $doctorRate, ?string $appliesTo = null): array
    {
        if ($appliesTo === 'product') {
            return [0, 0];
        }
        if ($appliesTo === 'service') {
            $services = $invoice->items->where('kind', '!=', 'product');
            $servicesTotal = $services->sum(fn ($i) => BillingService::cents($i->total));
            if ($servicesTotal <= 0) {
                return [0, 0];
            }
            // The receipt also pays the tax on the treatments, which is not shared.
            $gross = $servicesTotal + BillingService::cents($invoice->tax_services);
            $amount = intdiv($amount * $servicesTotal + intdiv($gross, 2), $gross);
            $commission = 0;
            foreach ($services as $item) {
                $lineBase = intdiv($amount * BillingService::cents($item->total) + intdiv($servicesTotal, 2), $servicesTotal);
                $rate = $item->commission_rate ?? ($item->service_id ? $serviceRates[$item->service_id] ?? null : null) ?? $doctorRate ?? 0;
                $commission += intdiv($lineBase * BillingService::cents($rate) + 5000, 10000);
            }

            return [$amount, $commission];
        }

        $total = BillingService::cents($invoice->total);
        $subtotal = BillingService::cents($invoice->subtotal);
        if ($total <= 0 || $subtotal <= 0) {
            return [0, 0];
        }
        // Without tax: what this money pays of the invoice's lines (after the invoice discount).
        $base = intdiv($amount * ($total - BillingService::cents($invoice->tax)) + intdiv($total, 2), $total);

        $commission = 0;
        $serviceBase = 0;
        foreach ($invoice->items as $item) {
            // Line share of the base in cents.
            $lineBase = intdiv($base * BillingService::cents($item->total) + intdiv($subtotal, 2), $subtotal);
            if ($item->kind === 'product') {
                continue; // products: no doctor share, not in the doctor's base
            }
            $rate = $item->commission_rate ?? ($item->service_id ? $serviceRates[$item->service_id] ?? null : null) ?? $doctorRate ?? 0;
            $serviceBase += $lineBase;
            // Rate in hundredths of a percent.
            $commission += intdiv($lineBase * BillingService::cents($rate) + 5000, 10000);
        }

        return [$serviceBase, $commission];
    }
}
