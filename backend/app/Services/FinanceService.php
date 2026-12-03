<?php

namespace App\Services;

use App\Models\CashAccount;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Expenses, cash/bank accounts and their movements. Amounts in integer cents.
 *
 * Account balance = opening balance + valid receipts into the account − valid expenses paid
 * from it + deposits − withdrawals ± transfers. Nothing is stored, so a voided document
 * immediately leaves the balance.
 */
class FinanceService
{
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit, protected TenantContext $tenant) {}

    // ---------------- Expenses ----------------

    public function createExpense(array $data, User $actor): Expense
    {
        return DB::transaction(function () use ($data, $actor) {
            $expense = new Expense([...Arr::except($data, 'number_date'), 'branch_id' => $data['branch_id'] ?? $actor->branch_id]);
            $expense->forceFill([
                'number' => $this->numbers->next('expense', 'EXP', $data['number_date'] ?? null), // internal callers only (legacy import)
                'amount' => BillingService::money(BillingService::cents($data['amount'])),
                'status' => 'valid',
                'created_by' => $actor->id,
            ])->save();
            $this->audit->log('expense.created', $expense, $expense->number, [], $expense->only(['amount', 'category', 'cash_account_id']));

            return $expense;
        });
    }

    public function voidExpense(Expense $expense, string $reason, User $actor): Expense
    {
        if ($expense->status === 'void') {
            throw ValidationException::withMessages(['expense' => 'المصروف ملغى مسبقاً.']);
        }
        $expense->forceFill(['status' => 'void', 'void_reason' => $reason, 'voided_at' => now(), 'voided_by' => $actor->id])->save();
        $this->audit->log('expense.voided', $expense, $reason, ['status' => 'valid'], ['status' => 'void']);

        return $expense;
    }

    // ---------------- Account movements ----------------

    public function recordMovement(CashAccount $account, array $data, User $actor): CashMovement
    {
        $movement = new CashMovement([...$data, 'cash_account_id' => $account->id]);
        $movement->forceFill([
            'amount' => BillingService::money(BillingService::cents($data['amount'])),
            'status' => 'valid',
            'created_by' => $actor->id,
        ])->save();
        $this->audit->log("cash.{$movement->type}", $movement, $movement->description, [], $movement->only(['cash_account_id', 'amount']));

        return $movement;
    }

    /** @return array{0: CashMovement, 1: CashMovement} */
    public function transfer(CashAccount $from, CashAccount $to, array $data, User $actor): array
    {
        if ($from->id === $to->id) {
            throw ValidationException::withMessages(['to_account_id' => 'اختر حساباً مختلفاً.']);
        }

        return DB::transaction(function () use ($from, $to, $data, $actor) {
            $id = (string) Str::uuid();
            $common = ['amount' => $data['amount'], 'moved_on' => $data['moved_on'], 'description' => $data['description'], 'reference' => $data['reference'] ?? null];
            $out = $this->recordMovement($from, [...$common, 'type' => 'transfer_out'], $actor);
            $in = $this->recordMovement($to, [...$common, 'type' => 'transfer_in'], $actor);
            CashMovement::whereIn('id', [$out->id, $in->id])->update(['transfer_id' => $id]);

            return [$out->refresh(), $in->refresh()];
        });
    }

    /** Voiding one side of a transfer voids both, so money never disappears into one account. */
    public function voidMovement(CashMovement $movement, string $reason): void
    {
        if ($movement->status === 'void') {
            throw ValidationException::withMessages(['movement' => 'الحركة ملغاة مسبقاً.']);
        }
        DB::transaction(function () use ($movement, $reason) {
            $query = $movement->transfer_id ? CashMovement::where('transfer_id', $movement->transfer_id) : CashMovement::whereKey($movement->id);
            $query->update(['status' => 'void', 'void_reason' => $reason, 'voided_at' => now()]);
            $this->audit->log('cash.voided', $movement, $reason);
        });
    }

    // ---------------- Balances & statements ----------------

    /** @return array<int, string> account id => balance */
    public function balances(Collection $accounts): array
    {
        $ids = $accounts->pluck('id');
        $sum = fn ($query, string $column = 'amount') => $query->whereIn('cash_account_id', $ids)->where('status', 'valid')
            ->groupBy('cash_account_id')->selectRaw("cash_account_id, SUM({$column}) as total")->pluck('total', 'cash_account_id');

        $receipts = $sum(Payment::query());
        $expenses = $sum(Expense::query());
        $in = $sum(CashMovement::whereIn('type', ['deposit', 'transfer_in']));
        $out = $sum(CashMovement::whereIn('type', ['withdrawal', 'transfer_out']));

        return $accounts->mapWithKeys(fn (CashAccount $a) => [$a->id => BillingService::money(
            BillingService::cents($a->opening_balance)
            + BillingService::cents($receipts[$a->id] ?? 0) - BillingService::cents($expenses[$a->id] ?? 0)
            + BillingService::cents($in[$a->id] ?? 0) - BillingService::cents($out[$a->id] ?? 0)
        )])->all();
    }

    /** Chronological ledger of one account, with running balance (dates in the organization's timezone). */
    public function statement(CashAccount $account, ?string $from, ?string $to): array
    {
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');

        $rows = Payment::with('patient:id,first_name,last_name')->where('cash_account_id', $account->id)->where('status', 'valid')->get()
            ->map(fn (Payment $p) => ['date' => CarbonImmutable::parse($p->paid_at)->setTimezone($tz)->toDateString(), 'sort' => $p->paid_at->timestamp, 'type' => 'receipt', 'id' => $p->id, 'number' => $p->number, 'description' => trim(($p->patient?->first_name ?? '').' '.($p->patient?->last_name ?? '')), 'in' => BillingService::cents($p->amount), 'out' => 0])
            ->concat(Expense::where('cash_account_id', $account->id)->where('status', 'valid')->get()
                ->map(fn (Expense $e) => ['date' => $e->spent_on->toDateString(), 'sort' => $e->spent_on->timestamp, 'type' => 'expense', 'id' => $e->id, 'number' => $e->number, 'description' => $e->description, 'in' => 0, 'out' => BillingService::cents($e->amount)]))
            ->concat(CashMovement::where('cash_account_id', $account->id)->where('status', 'valid')->get()
                ->map(fn (CashMovement $m) => ['date' => $m->moved_on->toDateString(), 'sort' => $m->moved_on->timestamp, 'type' => $m->type, 'id' => $m->id, 'number' => null, 'description' => $m->description,
                    'in' => in_array($m->type, ['deposit', 'transfer_in'], true) ? BillingService::cents($m->amount) : 0,
                    'out' => in_array($m->type, ['withdrawal', 'transfer_out'], true) ? BillingService::cents($m->amount) : 0]))
            ->sortBy([['date', 'asc'], ['sort', 'asc']])->values();

        $running = BillingService::cents($account->opening_balance);
        $opening = $running;
        $entries = [];
        foreach ($rows as $r) {
            $running += $r['in'] - $r['out'];
            if ($from && $r['date'] < $from) {
                $opening = $running;

                continue;
            }
            if ($to && $r['date'] > $to) {
                continue;
            }
            unset($r['sort']);
            $entries[] = [...$r, 'in' => BillingService::money($r['in']), 'out' => BillingService::money($r['out']), 'balance' => BillingService::money($running)];
        }
        $closing = $opening + array_sum(array_map(fn ($e) => BillingService::cents($e['in']) - BillingService::cents($e['out']), $entries));

        return ['opening_balance' => BillingService::money($opening), 'entries' => $entries, 'closing_balance' => BillingService::money($closing)];
    }
}
