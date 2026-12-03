<?php

namespace App\Services;

use App\Models\Expense;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\Payment;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Detailed reports as table rows for a period of clinic days (current branch, like every list).
 *
 * invoices, lines (each treatment / material billed), payments, doctors, patients, services,
 * products and expenses. Invoices count by issue date and exclude void ones; receipts by
 * receipt date; expenses by spending date. Each report returns `rows` and `totals`.
 */
class DetailReportService
{
    public const TYPES = ['invoices', 'lines', 'payments', 'doctors', 'patients', 'services', 'products', 'expenses'];

    /** Rows returned at most per report (the period is at most one year). */
    protected const LIMIT = 5000;

    protected string $tz;

    protected CarbonImmutable $start;

    protected CarbonImmutable $end;

    public function __construct(protected TenantContext $tenant) {}

    public function run(string $type, string $from, string $to, array $filters = []): array
    {
        $this->tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $this->start = CarbonImmutable::parse($from, $this->tz)->startOfDay();
        $this->end = CarbonImmutable::parse($to, $this->tz)->endOfDay();

        $rows = $this->{$type}($filters);

        return [
            'type' => $type,
            'period' => ['from' => $this->start->toDateString(), 'to' => $this->end->toDateString(), 'timezone' => $this->tz],
            'rows' => $rows->take(self::LIMIT)->values(),
            'truncated' => $rows->count() > self::LIMIT,
            'totals' => $this->totals($rows),
        ];
    }

    // ------------------------------------------------------------------ reports

    protected function invoices(array $f): Collection
    {
        return $this->invoiceQuery($f)->with(['items:id,invoice_id,kind,total,discount,commission_rate', 'patient:id,first_name,last_name,file_number', 'doctor:id,name', 'activeClaim'])
            ->orderBy('issued_at')->get()
            ->map(function (Invoice $i) {
                $products = $i->items->where('kind', 'product');
                $treatments = $i->items->where('kind', '!=', 'product');

                return [
                    'id' => $i->id,
                    'number' => $i->number,
                    'date' => $this->day($i->issued_at),
                    'patient' => $this->name($i->patient),
                    'file_number' => $i->patient?->file_number,
                    'doctor' => $i->doctor?->name,
                    'rate' => $i->commission_rate,
                    'treatments' => $this->sum($treatments, 'total'),
                    'products' => $this->sum($products, 'total'),
                    'discount' => BillingService::money(BillingService::cents($i->discount) + $i->items->sum(fn ($x) => BillingService::cents($x->discount ?? 0))),
                    'total' => $i->total,
                    'paid' => $i->paid_amount,
                    'insurance_due' => $i->insurance_due,
                    'balance' => $i->patient_balance, // what the patient owes
                    'status' => $i->status,
                ];
            });
    }

    protected function lines(array $f): Collection
    {
        $invoices = $this->invoiceQuery($f)->with(['patient:id,first_name,last_name,file_number', 'doctor:id,name'])->get()->keyBy('id');

        return InvoiceItem::whereIn('invoice_id', $invoices->keys())
            ->when($f['kind'] ?? null, fn ($q, $k) => $k === 'product' ? $q->where('kind', 'product') : $q->where('kind', '!=', 'product'))
            ->when($f['service_id'] ?? null, fn ($q, $id) => $q->where('service_id', $id))
            ->orderBy('invoice_id')->orderBy('id')->get()
            ->map(function (InvoiceItem $l) use ($invoices) {
                $i = $invoices[$l->invoice_id];

                return [
                    'invoice_id' => $i->id,
                    'number' => $i->number,
                    'date' => $this->day($i->issued_at),
                    'patient' => $this->name($i->patient),
                    'doctor' => $i->doctor?->name,
                    'kind' => $l->kind === 'product' ? 'product' : 'service',
                    'description' => $l->description,
                    'tooth' => $l->tooth_number,
                    'quantity' => $l->quantity,
                    'unit_price' => $l->unit_price,
                    'gross' => BillingService::money(BillingService::cents($l->total) + BillingService::cents($l->discount ?? 0)),
                    'discount' => BillingService::money(BillingService::cents($l->discount ?? 0)),
                    'total' => $l->total,
                    'rate' => $l->kind === 'product' ? null : $l->commission_rate,
                ];
            });
    }

    protected function payments(array $f): Collection
    {
        return Payment::with(['patient:id,first_name,last_name,file_number', 'account:id,name', 'allocations.invoice:id,number,doctor_id'])
            ->whereBetween('paid_at', [$this->start->utc(), $this->end->utc()])
            ->when($f['patient_id'] ?? null, fn ($q, $id) => $q->where('patient_id', $id))
            ->when($f['method'] ?? null, fn ($q, $m) => $q->where('method', $m))
            ->when($f['status'] ?? null, fn ($q, $s) => $q->where('status', $s))
            ->when($f['doctor_id'] ?? null, fn ($q, $id) => $q->whereHas('allocations.invoice', fn ($i) => $i->where('doctor_id', $id)))
            ->orderBy('paid_at')->get()
            ->map(fn (Payment $p) => [
                'id' => $p->id,
                'number' => $p->number,
                'date' => $this->day($p->paid_at),
                'patient' => $this->name($p->patient),
                'file_number' => $p->patient?->file_number,
                'method' => $p->method,
                'applies_to' => $p->applies_to,
                'account' => $p->account?->name,
                'invoices' => $p->allocations->pluck('invoice.number')->filter()->unique()->implode('، '),
                'amount' => $p->amount,
                'status' => $p->status,
            ]);
    }

    protected function doctors(array $f): Collection
    {
        $invoices = $this->invoiceQuery($f)->whereNotNull('doctor_id')->with(['items:id,invoice_id,kind,total,discount,commission_rate', 'doctor:id,name', 'activeClaim'])->get();

        return $invoices->groupBy('doctor_id')->map(function (Collection $g) {
            $items = $g->flatMap->items;
            $treatments = $items->where('kind', '!=', 'product');

            return [
                'doctor_id' => $g->first()->doctor_id,
                'doctor' => $g->first()->doctor?->name,
                'invoice_count' => $g->count(),
                'patient_count' => $g->pluck('patient_id')->unique()->count(),
                'treatments' => $this->sum($treatments, 'total'),
                'treatments_discount' => $this->sum($treatments, 'discount'),
                'products' => $this->sum($items->where('kind', 'product'), 'total'),
                'total' => $this->sum($g, 'total'),
                'paid' => $this->sum($g, 'paid_amount'),
                'insurance_due' => BillingService::money($g->sum(fn ($i) => $i->insuranceDueCents())),
                'balance' => BillingService::money($g->sum(fn ($i) => $i->balanceCents() - $i->insuranceDueCents())),
                // Doctor's share of the treatments billed (materials never count).
                'share' => BillingService::money((int) round($treatments->sum(fn ($i) => BillingService::cents($i->total) * BillingService::cents($i->commission_rate ?? 0) / 10000))),
            ];
        })->sortByDesc(fn ($r) => BillingService::cents($r['treatments']))->values();
    }

    protected function patients(array $f): Collection
    {
        $invoices = $this->invoiceQuery($f)->with(['items:id,invoice_id,kind,total', 'patient:id,first_name,last_name,file_number,phone', 'activeClaim'])->get();

        return $invoices->groupBy('patient_id')->map(fn (Collection $g) => [
            'patient_id' => $g->first()->patient_id,
            'patient' => $this->name($g->first()->patient),
            'file_number' => $g->first()->patient?->file_number,
            'phone' => $g->first()->patient?->phone,
            'invoice_count' => $g->count(),
            'last_visit' => $this->day($g->max('issued_at')),
            'treatments' => $this->sum($g->flatMap->items->where('kind', '!=', 'product'), 'total'),
            'products' => $this->sum($g->flatMap->items->where('kind', 'product'), 'total'),
            'total' => $this->sum($g, 'total'),
            'paid' => $this->sum($g, 'paid_amount'),
            'insurance_due' => BillingService::money($g->sum(fn ($i) => $i->insuranceDueCents())),
            'balance' => BillingService::money($g->sum(fn ($i) => $i->balanceCents() - $i->insuranceDueCents())),
        ])->sortByDesc(fn ($r) => BillingService::cents($r['total']))->values();
    }

    protected function services(array $f): Collection
    {
        $lines = $this->lines([...$f, 'kind' => 'service']);

        return $lines->groupBy('description')->map(fn (Collection $g, $name) => [
            'name' => $name,
            'quantity' => number_format($g->sum(fn ($l) => (float) $l['quantity']), 2, '.', ''),
            'invoice_count' => $g->pluck('invoice_id')->unique()->count(),
            'patient_count' => $g->pluck('patient')->unique()->count(),
            'gross' => $this->sum($g, 'gross'),
            'discount' => $this->sum($g, 'discount'),
            'total' => $this->sum($g, 'total'),
        ])->sortByDesc(fn ($r) => BillingService::cents($r['total']))->values();
    }

    protected function products(array $f): Collection
    {
        $invoiceIds = $this->invoiceQuery($f)->pluck('id');

        return InvoiceItem::whereIn('invoice_id', $invoiceIds)->where('kind', 'product')->get()
            ->groupBy(fn ($l) => $l->inventory_item_id ?: $l->description)
            ->map(function (Collection $g) {
                $revenue = $g->sum(fn ($l) => BillingService::cents($l->total));
                $cost = $g->sum(fn ($l) => intdiv(InventoryService::hundredths($l->quantity) * BillingService::cents($l->unit_cost ?? 0) + 50, 100));

                return [
                    'name' => $g->first()->description,
                    'quantity' => number_format($g->sum(fn ($l) => (float) $l->quantity), 2, '.', ''),
                    'invoice_count' => $g->pluck('invoice_id')->unique()->count(),
                    'gross' => BillingService::money($revenue + $g->sum(fn ($l) => BillingService::cents($l->discount ?? 0))),
                    'discount' => $this->sum($g, 'discount'),
                    'total' => BillingService::money($revenue),
                    'cost' => BillingService::money($cost),
                    'profit' => BillingService::money($revenue - $cost),
                    'margin' => $revenue > 0 ? number_format(($revenue - $cost) * 100 / $revenue, 1, '.', '') : null,
                ];
            })->sortByDesc(fn ($r) => BillingService::cents($r['profit']))->values();
    }

    protected function expenses(array $f): Collection
    {
        return Expense::with('account:id,name')
            ->whereDate('spent_on', '>=', $this->start->toDateString())->whereDate('spent_on', '<=', $this->end->toDateString())
            ->when($f['category'] ?? null, fn ($q, $c) => $q->where('category', $c))
            ->when($f['status'] ?? null, fn ($q, $s) => $q->where('status', $s))
            ->orderBy('spent_on')->orderBy('id')->get()
            ->map(fn (Expense $e) => [
                'id' => $e->id,
                'number' => $e->number,
                'date' => $e->spent_on->toDateString(),
                'category' => $e->category,
                'description' => $e->description,
                'method' => $e->method,
                'account' => $e->account?->name,
                'amount' => $e->amount,
                'status' => $e->status,
            ]);
    }

    // ------------------------------------------------------------------ helpers

    protected function invoiceQuery(array $f)
    {
        return Invoice::query()
            ->whereBetween('issued_at', [$this->start->utc(), $this->end->utc()])
            ->when(($f['status'] ?? null) === 'void', fn ($q) => $q->where('status', 'void'), fn ($q) => $q->where('status', '!=', 'void')->when($f['status'] ?? null, fn ($q, $s) => $q->where('status', $s)))
            ->when($f['doctor_id'] ?? null, fn ($q, $id) => $q->where('doctor_id', $id))
            ->when($f['patient_id'] ?? null, fn ($q, $id) => $q->where('patient_id', $id));
    }

    /** Sum of every money column of the rows (void receipts / expenses left out). */
    protected function totals(Collection $rows): array
    {
        $money = ['treatments', 'products', 'discount', 'total', 'paid', 'insurance_due', 'balance', 'amount', 'gross', 'cost', 'profit', 'share', 'treatments_discount'];
        $counted = $rows->filter(fn ($r) => ($r['status'] ?? 'valid') !== 'void');
        $out = ['count' => $rows->count()];
        foreach ($money as $k) {
            if ($rows->isNotEmpty() && array_key_exists($k, $rows->first())) {
                $out[$k] = BillingService::money($counted->sum(fn ($r) => BillingService::cents($r[$k] ?? 0)));
            }
        }
        if ($rows->isNotEmpty() && array_key_exists('quantity', $rows->first())) {
            $out['quantity'] = number_format($rows->sum(fn ($r) => (float) $r['quantity']), 2, '.', '');
        }

        return $out;
    }

    protected function sum(Collection $rows, string $key): string
    {
        return BillingService::money($rows->sum(fn ($r) => BillingService::cents(data_get($r, $key) ?? 0)));
    }

    protected function day($at): ?string
    {
        return $at ? CarbonImmutable::parse($at)->setTimezone($this->tz)->toDateString() : null;
    }

    protected function name($patient): string
    {
        return trim(($patient?->first_name ?? '').' '.($patient?->last_name ?? ''));
    }
}
