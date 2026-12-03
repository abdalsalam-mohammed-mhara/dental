<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\InsuranceClaim;
use App\Models\InsuranceCompany;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\PatientInsurance;
use App\Models\Payment;
use App\Services\AuditLogger;
use App\Services\BillingService;
use App\Services\InsuranceService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Health insurance (module: insurance).
 *
 * - insurance.manage: insurers, claims, insurer receipts.
 * - Patient policies: anyone who may view patients sees them (front desk checks the card);
 *   patients.update or insurance.manage may add or change them.
 */
class InsuranceController extends Controller
{
    use ListsResources;

    public function __construct(protected InsuranceService $insurance, protected AuditLogger $audit, protected TenantContext $tenant) {}

    // ---------------- Companies ----------------

    public function companies(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('insurance.manage') || $request->user()->hasPermission('patients.view'), 403);
        $query = InsuranceCompany::query();
        if (! $request->boolean('all')) {
            $query->where('is_active', true);
        }
        $page = $this->paginateList($request, $query, ['name', 'code', 'phone'], ['is_active'], ['name'], 'name');

        if ($request->user()->hasPermission('insurance.manage')) {
            $ids = $page->getCollection()->pluck('id');
            $approved = InsuranceClaim::whereIn('insurance_company_id', $ids)->where('status', 'approved')
                ->selectRaw('insurance_company_id, sum(approved_amount) as total')->groupBy('insurance_company_id')->pluck('total', 'insurance_company_id');
            $paid = Payment::where('payments.status', 'valid')
                ->join('insurance_claims', 'insurance_claims.id', '=', 'payments.insurance_claim_id')
                ->whereIn('insurance_claims.insurance_company_id', $ids)->where('insurance_claims.status', 'approved')
                ->selectRaw('insurance_claims.insurance_company_id as cid, sum(payments.amount) as total')->groupBy('cid')->pluck('total', 'cid');
            $pending = InsuranceClaim::whereIn('insurance_company_id', $ids)->whereIn('status', ['draft', 'submitted'])
                ->selectRaw('insurance_company_id, count(*) as c')->groupBy('insurance_company_id')->pluck('c', 'insurance_company_id');
            $page->getCollection()->transform(fn (InsuranceCompany $c) => [
                ...$c->toArray(),
                'receivable' => BillingService::money(BillingService::cents($approved[$c->id] ?? 0) - BillingService::cents($paid[$c->id] ?? 0)),
                'pending_claims' => (int) ($pending[$c->id] ?? 0),
            ]);
        }

        return response()->json($page);
    }

    public function storeCompany(Request $request): JsonResponse
    {
        $this->authorize('insurance.manage');
        $company = InsuranceCompany::create($this->validatedCompany($request));
        $this->audit->log('insurance_company.created', $company, $company->name);

        return response()->json(['data' => $company], 201);
    }

    public function updateCompany(Request $request, InsuranceCompany $company): JsonResponse
    {
        $this->authorize('insurance.manage');
        $original = $company->getAttributes();
        $company->update($this->validatedCompany($request, $company));
        $this->audit->logChanges('insurance_company.updated', $company, $original);

        return response()->json(['data' => $company]);
    }

    // ---------------- Patient policies ----------------

    public function policies(Request $request, Patient $patient): JsonResponse
    {
        abort_unless($request->user()->hasPermission('insurance.manage') || $request->user()->hasPermission('patients.view'), 403);
        $policies = PatientInsurance::with('company:id,name,default_coverage')->where('patient_id', $patient->id)
            ->orderByDesc('is_active')->orderByDesc('id')->get()
            ->map(fn (PatientInsurance $p) => [...$p->toArray(), 'effective_coverage' => $p->effectiveCoverage(), 'valid_today' => $p->isValidOn(now())]);

        return response()->json(['data' => $policies]);
    }

    public function storePolicy(Request $request, Patient $patient): JsonResponse
    {
        $this->authorizePolicies($request);
        $policy = PatientInsurance::create([...$this->validatedPolicy($request), 'patient_id' => $patient->id]);
        $this->audit->log('patient_insurance.created', $policy, $policy->member_number, [], ['patient_id' => $patient->id]);

        return response()->json(['data' => $policy->load('company:id,name')], 201);
    }

    public function updatePolicy(Request $request, PatientInsurance $policy): JsonResponse
    {
        $this->authorizePolicies($request);
        $data = $this->validatedPolicy($request, $policy);
        if (isset($data['insurance_company_id']) && $data['insurance_company_id'] !== $policy->insurance_company_id
            && InsuranceClaim::where('patient_insurance_id', $policy->id)->exists()) {
            abort(422, 'للبوليصة مطالبات؛ لا يتغير شركة التأمين. أضف بوليصة جديدة.');
        }
        $original = $policy->getAttributes();
        $policy->update($data);
        $this->audit->logChanges('patient_insurance.updated', $policy, $original);

        return response()->json(['data' => $policy->load('company:id,name')]);
    }

    // ---------------- Claims ----------------

    public function claims(Request $request): JsonResponse
    {
        $this->authorize('insurance.manage');
        $query = InsuranceClaim::with(['company:id,name', 'policy:id,member_number', 'patient:id,file_number,first_name,last_name', 'invoice:id,number,total,paid_amount,status'])
            ->withSum(['payments as paid_amount' => fn ($q) => $q->where('status', 'valid')], 'amount');
        $this->whereLocalDateRange($request, $query, 'created_at');
        if ($search = trim((string) $request->query('search', ''))) {
            $like = '%'.addcslashes($search, '%_\\').'%';
            $query->where(fn ($q) => $q->where('number', 'like', $like)->orWhere('insurer_reference', 'like', $like)
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('file_number', 'like', $like))
                ->orWhereHas('invoice', fn ($i) => $i->where('number', 'like', $like)));
            $request->query->remove('search');
        }

        // ?paid=1: approved and fully paid by the insurer; ?paid=0: still expected from the insurer.
        $paidSql = "(select coalesce(sum(p.amount), 0) from payments p where p.insurance_claim_id = insurance_claims.id and p.status = 'valid')";
        if ($request->query('paid') === '1') {
            $query->where('insurance_claims.status', 'approved')->whereRaw("{$paidSql} >= insurance_claims.approved_amount");
        } elseif ($request->query('paid') === '0') {
            $query->where(fn ($q) => $q->whereIn('insurance_claims.status', ['draft', 'submitted'])
                ->orWhere(fn ($a) => $a->where('insurance_claims.status', 'approved')->whereRaw("{$paidSql} < insurance_claims.approved_amount")));
        }
        $request->query->remove('paid');
        $page = $this->paginateList($request, $query, [], ['status', 'insurance_company_id', 'patient_id'], ['created_at', 'claimed_amount', 'number'], '-created_at');
        // Totals of every claim matching the filters (not only this page), for the printed statement.
        $base = (clone $query)->toBase();
        $base->columns = null;
        $base->bindings['select'] = []; // the withSum() column's bindings
        $base->bindings['order'] = [];
        $base->orders = null;
        $base->limit = null;
        $base->offset = null;
        $totals = $base->selectRaw("count(*) as n, coalesce(sum(case when insurance_claims.status = 'approved' then insurance_claims.approved_amount when insurance_claims.status in ('draft', 'submitted') then insurance_claims.claimed_amount else 0 end), 0) as expected, coalesce(sum({$paidSql}), 0) as paid")->first();
        $page->getCollection()->transform(fn (InsuranceClaim $c) => [
            ...$c->toArray(),
            'settled' => $c->status === 'approved' && BillingService::cents($c->paid_amount ?? 0) >= BillingService::cents($c->approved_amount),
        ]);

        return response()->json([...$page->toArray(), 'totals' => [
            'count' => (int) $totals->n,
            'expected' => BillingService::money(BillingService::cents($totals->expected)),
            'paid' => BillingService::money(BillingService::cents($totals->paid)),
            'outstanding' => BillingService::money(max(0, BillingService::cents($totals->expected) - BillingService::cents($totals->paid))),
        ]]);
    }

    public function showClaim(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');

        return response()->json(['data' => $this->present($claim)]);
    }

    /** Open a claim for one invoice under one of the patient's policies. */
    public function store(Request $request): JsonResponse
    {
        $this->authorize('insurance.manage');
        $data = $request->validate([
            'invoice_id' => ['required', 'integer'],
            'patient_insurance_id' => ['required', 'integer'],
            'claimed_amount' => ['nullable', 'numeric', 'min:0.01', 'max:99999999'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $invoice = Invoice::findOrFail($data['invoice_id']);
        $policy = PatientInsurance::with('company')->findOrFail($data['patient_insurance_id']);
        abort_unless($policy->company->is_active, 422, 'شركة التأمين موقوفة.');

        return response()->json(['data' => $this->present($this->insurance->create($invoice, $policy, $data, $request->user()))], 201);
    }

    public function submit(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');
        $data = $request->validate(['insurer_reference' => ['nullable', 'string', 'max:60']]);

        return response()->json(['data' => $this->present($this->insurance->submit($claim, $data['insurer_reference'] ?? null))]);
    }

    public function respond(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');
        $data = $request->validate([
            'approved_amount' => ['required', 'numeric', 'min:0'],
            'insurer_reference' => ['nullable', 'string', 'max:60'],
            'response_notes' => ['nullable', 'string', 'max:255'],
        ]);

        return response()->json(['data' => $this->present($this->insurance->respond($claim, $data))]);
    }

    public function pay(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');
        $this->authorize('payments.create');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'paid_at' => ['nullable', 'date'],
            'reference' => ['nullable', 'string', 'max:100'],
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
        ]);
        $this->insurance->recordPayment($claim, $data, $request->user());

        return response()->json(['data' => $this->present($claim->fresh())], 201);
    }

    /** Mark paid: approve if needed and record the insurer's receipt for what is left. */
    public function settle(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');
        $this->authorize('payments.create');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'approved_amount' => ['nullable', 'numeric', 'min:0'],
            'paid_at' => ['nullable', 'date', 'before_or_equal:now'],
            'reference' => ['nullable', 'string', 'max:60'],
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
        ]);

        return response()->json(['data' => $this->present($this->insurance->settle($claim, $data, $request->user()))]);
    }

    /** Mark not paid: void the insurer's receipts on the claim. */
    public function unsettle(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');
        $this->authorize('payments.void');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->present($this->insurance->unsettle($claim, $data['reason'], $request->user()))]);
    }

    public function cancel(Request $request, InsuranceClaim $claim): JsonResponse
    {
        $this->authorize('insurance.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->present($this->insurance->cancel($claim, $data['reason']))]);
    }

    // ------------------------------------------------------------------

    protected function present(InsuranceClaim $claim): array
    {
        $claim->load(['company:id,name,phone,email', 'policy', 'patient:id,file_number,first_name,last_name,phone', 'invoice:id,number,issued_at,total,paid_amount,status',
            'creator:id,name', 'payments:id,insurance_claim_id,number,amount,paid_at,status,reference,cash_account_id']);
        $paid = $this->insurance->paidCents($claim);
        $invoiceBalance = BillingService::cents($claim->invoice->total) - BillingService::cents($claim->invoice->paid_amount);

        return [
            ...$claim->toArray(),
            'paid_amount' => BillingService::money($paid),
            'outstanding' => BillingService::money($this->insurance->outstandingCents($claim)),
            'payable' => BillingService::money(min($this->insurance->outstandingCents($claim), max(0, $invoiceBalance))),
            'patient_share' => BillingService::money(max(0, BillingService::cents($claim->invoice->total) - BillingService::cents($claim->approved_amount ?? $claim->claimed_amount))),
            'settled' => $claim->status === 'approved' && $paid >= BillingService::cents($claim->approved_amount),
        ];
    }

    protected function authorizePolicies(Request $request): void
    {
        abort_unless($request->user()->hasPermission('insurance.manage') || $request->user()->hasPermission('patients.update'), 403);
    }

    protected function validatedCompany(Request $request, ?InsuranceCompany $company = null): array
    {
        $req = $company ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:150'],
            'code' => ['nullable', 'alpha_dash', 'max:30', Rule::unique('insurance_companies', 'code')->where('organization_id', $this->tenant->id())->ignore($company?->id)],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:150'],
            'default_coverage' => [$req, 'numeric', 'min:0', 'max:100'],
            'payment_terms_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }

    protected function validatedPolicy(Request $request, ?PatientInsurance $policy = null): array
    {
        $req = $policy ? 'sometimes' : 'required';

        return $request->validate([
            'insurance_company_id' => [$req, 'integer', Rule::exists('insurance_companies', 'id')->where('organization_id', $this->tenant->id())->where('is_active', true)],
            'member_number' => [$req, 'string', 'max:60'],
            'policy_number' => ['nullable', 'string', 'max:60'],
            'coverage' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'annual_limit' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'valid_from' => ['nullable', 'date'],
            'valid_to' => ['nullable', 'date', 'after_or_equal:valid_from'],
            'is_active' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
    }
}
