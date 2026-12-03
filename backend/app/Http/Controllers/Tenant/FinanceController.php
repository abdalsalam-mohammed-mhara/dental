<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\CashAccount;
use App\Models\CashMovement;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\CommissionPayoutService;
use App\Services\CommissionService;
use App\Services\DetailReportService;
use App\Services\FinanceService;
use App\Services\ReportService;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Module "finance": cash/bank accounts, expenses and the financial report. */
class FinanceController extends Controller
{
    use ListsResources;

    public function __construct(
        protected FinanceService $finance,
        protected ReportService $reports,
        protected AuditLogger $audit,
        protected TenantContext $tenant,
    ) {}

    // ---------------- Accounts ----------------

    /**
     * Account list. Users who receive or spend money need the names to pick one; balances are
     * shown only to account managers and report readers.
     */
    public function accounts(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('bank_accounts.manage') || $user->hasPermission('payments.create') || $user->hasPermission('expenses.manage') || $user->hasPermission('reports.financial'), 403);

        $query = CashAccount::with('branch:id,name')->orderByDesc('is_active')->orderBy('name');
        if (! $request->boolean('all')) {
            $query->where('is_active', true);
        }
        $accounts = $query->get();

        if ($user->hasPermission('bank_accounts.manage') || $user->hasPermission('reports.financial')) {
            $balances = $this->finance->balances($accounts);
            $accounts->each(fn ($a) => $a->setAttribute('balance', $balances[$a->id]));
        } else {
            $accounts = $accounts->map->only(['id', 'name', 'type', 'is_active']);
        }

        return response()->json(['data' => $accounts]);
    }

    public function storeAccount(Request $request): JsonResponse
    {
        $this->authorize('bank_accounts.manage');
        $account = CashAccount::create($this->validatedAccount($request));
        $this->audit->log('cash_account.created', $account, $account->name);

        return response()->json(['data' => $account], 201);
    }

    /** The opening balance is fixed once the account has movements (it would rewrite history). */
    public function updateAccount(Request $request, CashAccount $account): JsonResponse
    {
        $this->authorize('bank_accounts.manage');
        $data = $this->validatedAccount($request, $account);
        if (array_key_exists('opening_balance', $data) && (float) $data['opening_balance'] !== (float) $account->opening_balance && $this->hasActivity($account)) {
            abort(422, 'لا يمكن تعديل الرصيد الافتتاحي لحساب عليه حركات. سجّل إيداعاً أو سحباً بدلاً من ذلك.');
        }
        $original = $account->getAttributes();
        $account->update($data);
        $this->audit->logChanges('cash_account.updated', $account, $original);

        return response()->json(['data' => $account]);
    }

    public function accountStatement(Request $request, CashAccount $account): JsonResponse
    {
        abort_unless($request->user()->hasPermission('bank_accounts.manage') || $request->user()->hasPermission('reports.financial'), 403);
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return response()->json(['data' => [
            'account' => $account,
            ...$this->finance->statement($account, $data['from'] ?? null, $data['to'] ?? null),
        ]]);
    }

    public function storeMovement(Request $request, CashAccount $account): JsonResponse
    {
        $this->authorize('bank_accounts.manage');
        $data = $request->validate([
            'type' => ['required', Rule::in(['deposit', 'withdrawal'])],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'moved_on' => ['required', 'date', 'before_or_equal:today'],
            'description' => ['required', 'string', 'max:255'],
            'reference' => ['nullable', 'string', 'max:100'],
        ]);

        return response()->json(['data' => $this->finance->recordMovement($account, $data, $request->user())], 201);
    }

    public function transfer(Request $request): JsonResponse
    {
        $this->authorize('bank_accounts.manage');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'from_account_id' => ['required', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)],
            'to_account_id' => ['required', 'integer', 'different:from_account_id', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'moved_on' => ['required', 'date', 'before_or_equal:today'],
            'description' => ['required', 'string', 'max:255'],
            'reference' => ['nullable', 'string', 'max:100'],
        ]);
        $this->finance->transfer(CashAccount::findOrFail($data['from_account_id']), CashAccount::findOrFail($data['to_account_id']), $data, $request->user());

        return response()->json(['message' => 'تم التحويل.'], 201);
    }

    public function voidMovement(Request $request, CashMovement $movement): JsonResponse
    {
        $this->authorize('bank_accounts.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $this->finance->voidMovement($movement, $data['reason']);

        return response()->json(['message' => 'تم إلغاء الحركة.']);
    }

    // ---------------- Expenses ----------------

    public function expenses(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('expenses.manage') || $request->user()->hasPermission('reports.financial'), 403);
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);
        $query = Expense::with(['account:id,name', 'supplier:id,name', 'creator:id,name']);
        if ($from = $request->query('from')) {
            $query->whereDate('spent_on', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $query->whereDate('spent_on', '<=', $to);
        }
        $total = (clone $query)->where('status', 'valid')->sum('amount');
        $page = $this->paginateList($request, $query, ['number', 'description', 'reference', 'category'], ['category', 'cash_account_id', 'supplier_id', 'status', 'method', 'branch_id'], ['spent_on', 'amount', 'number'], '-spent_on');

        return response()->json([...$page->toArray(), 'total_valid' => number_format((float) $total, 2, '.', '')]);
    }

    /** Categories already used by the organization (the UI adds common defaults). */
    public function expenseCategories(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('expenses.manage') || $request->user()->hasPermission('reports.financial'), 403);

        return response()->json(['data' => Expense::query()->distinct()->orderBy('category')->pluck('category')]);
    }

    public function storeExpense(Request $request): JsonResponse
    {
        $this->authorize('expenses.manage');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'spent_on' => ['required', 'date', 'before_or_equal:today'],
            'category' => ['required', 'string', 'max:60'],
            'description' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'method' => ['required', Rule::in(Expense::METHODS)],
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
            'supplier_id' => ['nullable', 'integer', Rule::exists('suppliers', 'id')->where('organization_id', $orgId)],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        return response()->json(['data' => $this->finance->createExpense($data, $request->user())], 201);
    }

    public function voidExpense(Request $request, Expense $expense): JsonResponse
    {
        $this->authorize('expenses.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->finance->voidExpense($expense, $data['reason'], $request->user())]);
    }

    // ---------------- Report ----------------

    /** Doctor commissions on collected money. Doctors with commissions.view_own see only their own. */
    public function commissions(Request $request, CommissionService $commissions): JsonResponse
    {
        $user = $request->user();
        $all = $user->hasPermission('reports.financial');
        abort_unless($all || $user->hasPermission('commissions.view_own'), 403);
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $this->tenant->id())->where('user_type', 'staff')],
        ]);
        [$from, $to] = $this->period($data);
        $doctorId = $all ? ($data['doctor_id'] ?? null) : $user->id;

        return response()->json(['data' => $commissions->report($from, $to, $doctorId)]);
    }

    /** Detailed reports as tables: one type, a period and optional filters. */
    public function details(Request $request, DetailReportService $details): JsonResponse
    {
        $this->authorize('reports.financial');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'type' => ['required', Rule::in(DetailReportService::TYPES)],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)],
            'patient_id' => ['nullable', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)],
            'service_id' => ['nullable', 'integer', Rule::exists('services', 'id')->where('organization_id', $orgId)],
            'kind' => ['nullable', Rule::in(['service', 'product'])],
            'status' => ['nullable', 'string', 'max:20'],
            'method' => ['nullable', Rule::in(Payment::METHODS)],
            'category' => ['nullable', 'string', 'max:60'],
        ]);
        [$from, $to] = $this->period($data);

        return response()->json(['data' => $details->run($data['type'], $from, $to, $data)]);
    }

    /** A doctor's commission file for one year: months, invoices, paid and due. */
    public function doctorFile(Request $request, int $doctor, CommissionPayoutService $payouts): JsonResponse
    {
        $user = $request->user();
        $all = $user->hasPermission('reports.financial');
        abort_unless($all || ($user->hasPermission('commissions.view_own') && $user->id === $doctor), 403);
        $data = $request->validate(['year' => ['nullable', 'integer', 'min:2000', 'max:2100']]);
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');

        return response()->json(['data' => $payouts->file($this->doctor($doctor), (int) ($data['year'] ?? CarbonImmutable::now($tz)->year))]);
    }

    /** Pay a doctor his due of a month (all of it or chosen invoices); saved as an expense. */
    public function payCommission(Request $request, int $doctor, CommissionPayoutService $payouts): JsonResponse
    {
        $this->authorize('expenses.manage');
        $this->authorize('reports.financial');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'month' => ['required', 'date_format:Y-m'],
            'invoice_ids' => ['nullable', 'array', 'max:500'],
            'invoice_ids.*' => ['integer', 'distinct'],
            'paid_on' => ['required', 'date', 'before_or_equal:today'],
            'method' => ['required', Rule::in(Expense::METHODS)],
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        return response()->json(['data' => $payouts->pay($this->doctor($doctor), $data, $request->user())], 201);
    }

    public function report(Request $request): JsonResponse
    {
        $this->authorize('reports.financial');
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $this->tenant->id())],
        ]);
        [$from, $to] = $this->period($data);

        return response()->json(['data' => $this->reports->financial($from, $to, $data['branch_id'] ?? null)]);
    }

    /** Report period in clinic days: defaults to this month so far, at most one year. */
    protected function period(array $data): array
    {
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $today = CarbonImmutable::now($tz);
        $from = $data['from'] ?? $today->startOfMonth()->toDateString();
        $to = $data['to'] ?? $today->toDateString();
        if (CarbonImmutable::parse($from)->diffInDays(CarbonImmutable::parse($to)) > 366) {
            abort(422, 'أقصى مدة للتقرير سنة واحدة.');
        }

        return [$from, $to];
    }

    // ------------------------------------------------------------------

    /** A staff member of this organization (404 otherwise). */
    protected function doctor(int $id): User
    {
        return User::where('organization_id', $this->tenant->id())->where('user_type', 'staff')->findOrFail($id);
    }

    protected function validatedAccount(Request $request, ?CashAccount $account = null): array
    {
        $req = $account ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:100'],
            'type' => [$req, Rule::in(CashAccount::TYPES)],
            'bank_name' => ['nullable', 'string', 'max:100'],
            'account_number' => ['nullable', 'string', 'max:60'],
            'opening_balance' => ['sometimes', 'numeric', 'min:-99999999', 'max:99999999'],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $this->tenant->id())->whereNull('deleted_at')],
            'is_active' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
    }

    protected function hasActivity(CashAccount $account): bool
    {
        return Payment::where('cash_account_id', $account->id)->exists()
            || Expense::where('cash_account_id', $account->id)->exists()
            || CashMovement::where('cash_account_id', $account->id)->exists();
    }
}
