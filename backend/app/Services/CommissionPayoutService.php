<?php

namespace App\Services;

use App\Models\CommissionPayout;
use App\Models\Invoice;
use App\Models\PaymentAllocation;
use App\Models\Service;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A doctor's commission file: his invoices month by month (the invoice's month, clinic time),
 * what each one earns him, what was paid and what is still due.
 *
 * - The share of an invoice = its treatment lines × the case rate. Materials sold on the invoice
 *   are shown apart and never count.
 * - Due now = the share of the money collected so far on the invoice (same rule as the
 *   commissions report: CommissionService::share), minus what was already paid on it.
 * - A payout pays a whole month or chosen invoices of it. It is saved as one expense
 *   ("عمولات الأطباء") plus one line per invoice, so an invoice added to a month later can be paid
 *   later in that same month. Voiding the expense cancels the payout.
 */
class CommissionPayoutService
{
    public const EXPENSE_CATEGORY = 'عمولات الأطباء';

    public function __construct(
        protected TenantContext $tenant,
        protected CommissionService $commissions,
        protected FinanceService $finance,
        protected AuditLogger $audit,
    ) {}

    public function file(User $doctor, int $year): array
    {
        $tz = $this->tz();
        $rows = $this->rows($doctor, CarbonImmutable::create($year, 1, 1, 0, 0, 0, $tz), CarbonImmutable::create($year, 12, 31, 0, 0, 0, $tz)->endOfDay());

        $months = $rows->groupBy('month')->map(fn (Collection $list, string $month) => [
            'month' => $month,
            ...$this->totals($list),
            'invoices' => $list->sortBy('issued_at')->values(),
        ])->sortKeysDesc()->values();

        $payouts = CommissionPayout::with('expense:id,number,spent_on,method,status,amount')
            ->where('doctor_id', $doctor->id)
            ->where('month', 'like', $year.'-%')
            ->get()
            ->groupBy('expense_id')
            ->map(fn ($lines) => [
                'expense_id' => $lines[0]->expense_id,
                'number' => $lines[0]->expense?->number,
                'paid_on' => $lines[0]->expense?->spent_on?->toDateString(),
                'method' => $lines[0]->expense?->method,
                'status' => $lines[0]->expense?->status,
                'month' => $lines[0]->month,
                'invoice_count' => $lines->count(),
                'amount' => BillingService::money($lines->sum(fn ($l) => BillingService::cents($l->amount))),
            ])->sortByDesc('paid_on')->values();

        return [
            'doctor' => ['id' => $doctor->id, 'name' => $doctor->name],
            'year' => $year,
            'totals' => $this->totals($rows),
            'months' => $months,
            'payouts' => $payouts,
        ];
    }

    /** Pay a doctor what is due on a month: every invoice of it, or the chosen ones. */
    public function pay(User $doctor, array $data, User $actor): array
    {
        return DB::transaction(function () use ($doctor, $data, $actor) {
            // One payout at a time per doctor, so the same invoice is never paid twice.
            User::whereKey($doctor->id)->lockForUpdate()->first();

            $tz = $this->tz();
            $start = CarbonImmutable::createFromFormat('Y-m-d', $data['month'].'-01', $tz)->startOfDay();
            $rows = $this->rows($doctor, $start, $start->endOfMonth());
            if (! empty($data['invoice_ids'])) {
                $rows = $rows->whereIn('invoice_id', array_map('intval', $data['invoice_ids']));
            }
            $rows = $rows->filter(fn ($r) => BillingService::cents($r['payable']) > 0)->values();
            if ($rows->isEmpty()) {
                throw ValidationException::withMessages(['invoice_ids' => 'لا يوجد مستحق غير مسدد في الفواتير المختارة.']);
            }

            $amount = $rows->sum(fn ($r) => BillingService::cents($r['payable']));
            $expense = $this->finance->createExpense([
                'spent_on' => $data['paid_on'],
                'category' => self::EXPENSE_CATEGORY,
                'description' => "مستحقات الطبيب {$doctor->name} عن شهر {$data['month']} ({$rows->count()} فاتورة)",
                'amount' => BillingService::money($amount),
                'method' => $data['method'],
                'cash_account_id' => $data['cash_account_id'] ?? null,
                'reference' => $data['reference'] ?? null,
                'notes' => $data['notes'] ?? null,
            ], $actor);

            foreach ($rows as $r) {
                CommissionPayout::create([
                    'branch_id' => $r['branch_id'],
                    'doctor_id' => $doctor->id,
                    'invoice_id' => $r['invoice_id'],
                    'expense_id' => $expense->id,
                    'month' => $data['month'],
                    'amount' => $r['payable'],
                    'created_by' => $actor->id,
                ]);
            }
            $this->audit->log('commission.paid', $expense, $doctor->name.' '.$data['month'], [], ['amount' => $expense->amount, 'invoices' => $rows->pluck('invoice_number')->all()]);

            return ['expense' => $expense, 'amount' => BillingService::money($amount), 'invoice_count' => $rows->count()];
        });
    }

    /**
     * One row per invoice of the doctor issued in [from, to] (clinic time), not void.
     */
    protected function rows(User $doctor, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        $tz = $this->tz();
        $invoices = Invoice::with(['items:id,invoice_id,kind,service_id,description,quantity,total,commission_rate', 'patient:id,first_name,last_name,file_number'])
            ->where('doctor_id', $doctor->id)
            ->where('status', '!=', Invoice::STATUS_VOID)
            ->whereBetween('issued_at', [$from->utc(), $to->utc()])
            ->get();
        if ($invoices->isEmpty()) {
            return collect();
        }

        $allocations = PaymentAllocation::query()
            ->join('payments', 'payments.id', '=', 'payment_allocations.payment_id')
            ->where('payments.organization_id', $this->tenant->id())
            ->where('payments.status', 'valid')
            ->whereIn('payment_allocations.invoice_id', $invoices->pluck('id'))
            ->get(['payment_allocations.invoice_id', 'payment_allocations.amount', 'payments.applies_to'])
            ->groupBy('invoice_id');
        $paid = CommissionPayout::query()
            ->join('expenses', 'expenses.id', '=', 'commission_payouts.expense_id')
            ->where('expenses.status', 'valid')
            ->where('commission_payouts.doctor_id', $doctor->id)
            ->whereIn('commission_payouts.invoice_id', $invoices->pluck('id'))
            ->groupBy('commission_payouts.invoice_id')
            ->selectRaw('commission_payouts.invoice_id, SUM(commission_payouts.amount) as paid')
            ->pluck('paid', 'invoice_id');
        $serviceRates = Service::withTrashed()->whereIn('id', $invoices->flatMap->items->pluck('service_id')->filter()->unique())->pluck('commission_rate', 'id');

        return $invoices->map(function (Invoice $invoice) use ($allocations, $paid, $serviceRates, $doctor, $tz) {
            $treatments = $invoice->items->where('kind', '!=', 'product');
            $productsC = $invoice->items->where('kind', 'product')->sum(fn ($i) => BillingService::cents($i->total));
            $treatmentsC = $treatments->sum(fn ($i) => BillingService::cents($i->total));
            // An old-style invoice discount (not spread on the lines) lowers the treatments too.
            $subtotal = BillingService::cents($invoice->subtotal);
            $factor = $subtotal > 0 ? (BillingService::cents($invoice->total) - BillingService::cents($invoice->tax)) / $subtotal : 1;
            $treatmentsNetC = (int) round($treatmentsC * min($factor, 1));

            $rateOf = fn ($item) => $item->commission_rate ?? ($item->service_id ? $serviceRates[$item->service_id] ?? null : null) ?? $doctor->commission_rate ?? 0;
            $shareC = (int) round($treatments->sum(fn ($i) => BillingService::cents($i->total) * min($factor, 1) * BillingService::cents($rateOf($i)) / 10000));

            $collectedC = 0;
            $earnedC = 0;
            foreach ($allocations[$invoice->id] ?? [] as $a) {
                [$base, $commission] = $this->commissions->share($invoice, BillingService::cents($a->amount), $serviceRates, $doctor->commission_rate, $a->applies_to);
                $collectedC += $base;
                $earnedC += $commission;
            }
            $paidC = BillingService::cents($paid[$invoice->id] ?? 0);
            $rates = $treatments->map(fn ($i) => (float) $rateOf($i))->unique()->values();

            return [
                'invoice_id' => $invoice->id,
                'invoice_number' => $invoice->number,
                'branch_id' => $invoice->branch_id,
                'issued_at' => $invoice->issued_at->setTimezone($tz)->toDateString(),
                'month' => $invoice->issued_at->setTimezone($tz)->format('Y-m'),
                'status' => $invoice->status,
                'patient' => trim(($invoice->patient?->first_name ?? '').' '.($invoice->patient?->last_name ?? '')),
                'rate' => $rates->count() === 1 ? number_format($rates[0], 2, '.', '') : null,
                'invoice_total' => BillingService::money(BillingService::cents($invoice->total)),
                'products_total' => BillingService::money($productsC),
                'treatments_total' => BillingService::money($treatmentsNetC),
                'share' => BillingService::money($shareC),
                'collected' => BillingService::money($collectedC),
                'earned' => BillingService::money($earnedC),
                'paid' => BillingService::money($paidC),
                'payable' => BillingService::money(max($earnedC - $paidC, 0)),
                'waiting' => BillingService::money(max($shareC - $earnedC, 0)),
            ];
        });
    }

    protected function totals(Collection $rows): array
    {
        $sum = fn (string $k) => BillingService::money($rows->sum(fn ($r) => BillingService::cents($r[$k])));
        $treatments = $rows->sum(fn ($r) => BillingService::cents($r['treatments_total']));
        $share = $rows->sum(fn ($r) => BillingService::cents($r['share']));

        return [
            'invoice_count' => $rows->count(),
            'invoice_total' => $sum('invoice_total'),
            'products_total' => $sum('products_total'),
            'treatments_total' => $sum('treatments_total'),
            'share' => $sum('share'),
            'clinic_share' => BillingService::money($treatments - $share),
            'collected' => $sum('collected'),
            'earned' => $sum('earned'),
            'paid' => $sum('paid'),
            'payable' => $sum('payable'),
            'waiting' => $sum('waiting'),
        ];
    }

    protected function tz(): string
    {
        return $this->tenant->organization()?->timezone ?: config('app.timezone');
    }
}
