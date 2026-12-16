<?php

namespace App\Services;

use App\Models\Expense;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Models\PaymentAllocation;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;

/**
 * Financial report for a period of whole days in the organization's timezone.
 *
 * - Invoiced = non-void invoices issued in the period (accrual view).
 * - Collected = valid receipts dated in the period (cash view).
 * - Net = collected − expenses (cash in − cash out).
 * - Outstanding and aging are "as of now", for all open invoices regardless of the period.
 */
class ReportService
{
    public function __construct(protected TenantContext $tenant) {}

    public function financial(string $from, string $to, ?int $branchId = null): array
    {
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $start = CarbonImmutable::parse($from, $tz)->startOfDay();
        $end = CarbonImmutable::parse($to, $tz)->endOfDay();
        $branch = fn ($q) => $branchId ? $q->where('branch_id', $branchId) : $q;
        $c = fn ($v) => BillingService::cents($v);
        $m = fn (int $v) => BillingService::money($v);

        $invoices = $branch(Invoice::query())->where('status', '!=', 'void')->whereBetween('issued_at', [$start->utc(), $end->utc()]);
        $invoiceRows = (clone $invoices)->with('doctor:id,name')->get(['id', 'doctor_id', 'total', 'paid_amount', 'discount', 'tax']);
        $payments = $branch(Payment::query())->where('status', 'valid')->whereBetween('paid_at', [$start->utc(), $end->utc()])->get(['id', 'amount', 'method', 'paid_at', 'applies_to']);
        $expenses = $branch(Expense::query())->where('status', 'valid')->whereDate('spent_on', '>=', $start->toDateString())->whereDate('spent_on', '<=', $end->toDateString())->get(['amount', 'category', 'spent_on']);

        $itemDiscounts = InvoiceItem::whereIn('invoice_id', $invoiceRows->pluck('id'))->sum('discount');
        $collected = $payments->sum(fn ($p) => $c($p->amount));
        $spent = $expenses->sum(fn ($e) => $c($e->amount));

        // Daily series (clinic calendar days).
        $days = [];
        foreach (CarbonPeriod::create($start->toDateString(), $end->toDateString()) as $day) {
            $days[$day->toDateString()] = ['date' => $day->toDateString(), 'collected' => 0, 'expenses' => 0];
        }
        foreach ($payments as $p) {
            $d = CarbonImmutable::parse($p->paid_at)->setTimezone($tz)->toDateString();
            if (isset($days[$d])) {
                $days[$d]['collected'] += $c($p->amount);
            }
        }
        foreach ($expenses as $e) {
            $d = $e->spent_on->toDateString();
            if (isset($days[$d])) {
                $days[$d]['expenses'] += $c($e->amount);
            }
        }

        // Services and retail products are reported apart (products pay no doctor share).
        $lines = InvoiceItem::query()->whereIn('invoice_id', $invoiceRows->pluck('id'))
            ->get(['kind', 'service_id', 'inventory_item_id', 'description', 'quantity', 'total', 'discount', 'unit_cost']);
        $productLines = $lines->where('kind', 'product');
        $productRevenue = $productLines->sum(fn ($i) => $c($i->total));
        $productCost = $productLines->sum(fn ($i) => intdiv(InventoryService::hundredths($i->quantity) * $c($i->unit_cost ?? 0) + 50, 100));
        $byProduct = $productLines->groupBy('inventory_item_id')
            ->map(fn ($g) => ['inventory_item_id' => $g->first()->inventory_item_id, 'name' => $g->first()->description, 'quantity' => round($g->sum(fn ($i) => (float) $i->quantity), 2), 'total' => $g->sum(fn ($i) => $c($i->total))])
            ->sortByDesc('total')->values()->take(15)
            ->map(fn ($r) => [...$r, 'total' => $m($r['total'])]);

        // Revenue by service (service lines of the period's invoices).
        $byService = $lines->where('kind', '!=', 'product')
            ->groupBy(fn ($i) => $i->service_id ? 's'.$i->service_id : 'd'.$i->description)
            ->map(fn ($g) => ['service_id' => $g->first()->service_id, 'name' => $g->first()->description, 'quantity' => round($g->sum(fn ($i) => (float) $i->quantity), 2), 'total' => $g->sum(fn ($i) => $c($i->total))])
            ->sortByDesc('total')->values()->take(15)
            ->map(fn ($r) => [...$r, 'total' => $m($r['total'])]);

        $productsCollected = $this->productsCollected($payments);

        return [
            'period' => ['from' => $start->toDateString(), 'to' => $end->toDateString(), 'timezone' => $tz],
            'summary' => [
                'invoiced' => $m($invoiceRows->sum(fn ($i) => $c($i->total))),
                'invoice_count' => $invoiceRows->count(),
                'discounts' => $m($invoiceRows->sum(fn ($i) => $c($i->discount)) + $c($itemDiscounts)),
                'tax' => $m($invoiceRows->sum(fn ($i) => $c($i->tax))),
                'collected' => $m($collected),
                'receipt_count' => $payments->count(),
                'expenses' => $m($spent),
                'net' => $m($collected - $spent),
                // Invoiced amounts by kind, before the invoice-level discount and tax.
                'services_revenue' => $m($lines->where('kind', '!=', 'product')->sum(fn ($i) => $c($i->total))),
                'products_revenue' => $m($productRevenue),
                'products_cost' => $m($productCost),
                'products_profit' => $m($productRevenue - $productCost),
                // Discounts given on each kind (line discounts; the reception desk splits them).
                'services_discounts' => $m($lines->where('kind', '!=', 'product')->sum(fn ($i) => $c($i->discount ?? 0))),
                'products_discounts' => $m($productLines->sum(fn ($i) => $c($i->discount ?? 0))),
                // Money received for each kind: receipts the desk took for one kind count for it;
                // other receipts are split by the lines of the invoices they paid (credit → services).
                'services_collected' => $m($collected - $productsCollected),
                'products_collected' => $m($productsCollected),
            ],
            'collections_by_method' => $payments->groupBy('method')->map(fn ($g, $k) => ['method' => $k, 'count' => $g->count(), 'total' => $m($g->sum(fn ($p) => $c($p->amount)))])->sortByDesc(fn ($r) => $c($r['total']))->values(),
            'expenses_by_category' => $expenses->groupBy('category')->map(fn ($g, $k) => ['category' => $k, 'count' => $g->count(), 'total' => $m($g->sum(fn ($e) => $c($e->amount)))])->sortByDesc(fn ($r) => $c($r['total']))->values(),
            'by_doctor' => $invoiceRows->groupBy(fn ($i) => $i->doctor_id ?? 0)->map(fn ($g) => [
                'doctor_id' => $g->first()->doctor_id,
                'name' => $g->first()->doctor?->name,
                'invoice_count' => $g->count(),
                'invoiced' => $m($g->sum(fn ($i) => $c($i->total))),
                'paid' => $m($g->sum(fn ($i) => $c($i->paid_amount))),
            ])->sortByDesc(fn ($r) => $c($r['invoiced']))->values(),
            'by_service' => $byService,
            'by_product' => $byProduct,
            'daily' => array_values(array_map(fn ($d) => [...$d, 'collected' => $m($d['collected']), 'expenses' => $m($d['expenses'])], $days)),
            'outstanding' => $this->aging($branchId),
        ];
    }

    /** Cents of these receipts that paid for products. */
    protected function productsCollected($payments): int
    {
        $tagged = $payments->where('applies_to', 'product')->sum(fn ($p) => BillingService::cents($p->amount));
        $general = $payments->whereNull('applies_to')->pluck('id');
        if ($general->isEmpty()) {
            return $tagged;
        }
        $allocations = PaymentAllocation::whereIn('payment_id', $general)->get(['invoice_id', 'amount']);
        $items = InvoiceItem::whereIn('invoice_id', $allocations->pluck('invoice_id')->unique())->get(['invoice_id', 'kind', 'total'])->groupBy('invoice_id');
        $share = 0;
        foreach ($allocations as $a) {
            $lines = $items->get($a->invoice_id, collect());
            $all = $lines->sum(fn ($i) => BillingService::cents($i->total));
            $products = $lines->where('kind', 'product')->sum(fn ($i) => BillingService::cents($i->total));
            if ($all > 0 && $products > 0) {
                $share += intdiv(BillingService::cents($a->amount) * $products + intdiv($all, 2), $all);
            }
        }

        return $tagged + $share;
    }

    /** Open invoice balances as of now, by age of the invoice. */
    protected function aging(?int $branchId): array
    {
        $query = Invoice::query()->whereIn('status', ['unpaid', 'partial']);
        if ($branchId) {
            $query->where('branch_id', $branchId);
        }
        $buckets = ['0_30' => 0, '31_60' => 0, '61_90' => 0, '90_plus' => 0];
        $count = 0;
        foreach ($query->get(['issued_at', 'total', 'paid_amount']) as $inv) {
            $due = BillingService::cents($inv->total) - BillingService::cents($inv->paid_amount);
            if ($due <= 0) {
                continue;
            }
            $count++;
            $age = (int) $inv->issued_at->diffInDays(now());
            $key = $age <= 30 ? '0_30' : ($age <= 60 ? '31_60' : ($age <= 90 ? '61_90' : '90_plus'));
            $buckets[$key] += $due;
        }

        return [
            'total' => BillingService::money(array_sum($buckets)),
            'invoice_count' => $count,
            'buckets' => array_map(fn ($v) => BillingService::money($v), $buckets),
        ];
    }
}
