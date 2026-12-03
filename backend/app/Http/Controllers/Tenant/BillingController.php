<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Payment;
use App\Services\BillingService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BillingController extends Controller
{
    use ListsResources;

    public function __construct(protected BillingService $billing, protected TenantContext $tenant) {}

    // ---------------- Invoices ----------------

    public function invoices(Request $request): JsonResponse
    {
        $this->authorize('invoices.view');
        $query = Invoice::with(['patient:id,file_number,first_name,last_name', 'doctor:id,name', 'activeClaim:id,invoice_id,number,status,claimed_amount,approved_amount']);
        $this->whereLocalDateRange($request, $query, 'issued_at');

        return response()->json($this->paginateList($request, $query, ['number'], ['status', 'patient_id', 'doctor_id', 'branch_id'], ['issued_at', 'total', 'number'], '-issued_at'));
    }

    public function showInvoice(Invoice $invoice): JsonResponse
    {
        $this->authorize('invoices.view');

        return response()->json(['data' => $invoice->load([
            'items', 'patient:id,file_number,first_name,last_name,phone', 'doctor:id,name',
            'allocations.payment:id,number,paid_at,method,status', 'activeClaim.company:id,name',
        ])]);
    }

    public function storeInvoice(Request $request): JsonResponse
    {
        $this->authorize('invoices.create');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'patient_id' => ['required', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'appointment_id' => ['nullable', 'integer', Rule::exists('appointments', 'id')->where('organization_id', $orgId)->where('patient_id', $request->input('patient_id'))],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('user_type', 'staff')],
            // Doctor's share for THIS case: required with a doctor, 35–70 % in steps of 5.
            'commission_rate' => ['nullable', 'required_with:doctor_id', 'integer', 'between:35,70', 'multiple_of:5'],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'issued_at' => ['nullable', 'date', 'before_or_equal:now'],
            'due_date' => ['nullable', 'date'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'tax' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'apply_credit' => ['sometimes', 'boolean'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.service_id' => ['nullable', 'integer'],
            'items.*.inventory_item_id' => ['nullable', 'integer', 'distinct'],
            'items.*.description' => ['nullable', 'string', 'max:255'],
            'items.*.quantity' => ['nullable', 'numeric', 'gt:0', 'max:10000'],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'items.*.discount' => ['nullable', 'numeric', 'min:0'],
            'items.*.tooth_number' => ['nullable', 'string', 'max:10'],
            // A completed treatment-plan procedure: the line then takes the plan's agreed price.
            'items.*.treatment_plan_item_id' => ['nullable', 'integer', 'distinct'],
        ], [
            'commission_rate.required_with' => 'حدد نسبة الطبيب لهذه الحالة.',
            'commission_rate.integer' => 'نسبة الطبيب من 35% إلى 70% بخطوات 5%.',
            'commission_rate.between' => 'نسبة الطبيب من 35% إلى 70% بخطوات 5%.',
            'commission_rate.multiple_of' => 'نسبة الطبيب من 35% إلى 70% بخطوات 5%.',
        ]);

        // Price overrides are allowed only for users who manage prices.
        if (! $request->user()->hasPermission('services.manage')) {
            foreach ($data['items'] as $i => $item) {
                if ((! empty($item['service_id']) || ! empty($item['inventory_item_id'])) && array_key_exists('unit_price', $item)) {
                    unset($data['items'][$i]['unit_price']);
                }
            }
        }

        return response()->json(['data' => $this->billing->createInvoice($data, $request->user())], 201);
    }

    public function voidInvoice(Request $request, Invoice $invoice): JsonResponse
    {
        $this->authorize('invoices.void');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->billing->voidInvoice($invoice, $data['reason'], $request->user())]);
    }

    // ---------------- Payments ----------------

    public function payments(Request $request): JsonResponse
    {
        $this->authorize('invoices.view');
        $query = Payment::with(['patient:id,file_number,first_name,last_name', 'receiver:id,name', 'account:id,name']);
        $this->whereLocalDateRange($request, $query, 'paid_at');

        return response()->json($this->paginateList($request, $query, ['number', 'reference'], ['status', 'method', 'patient_id', 'branch_id', 'cash_account_id'], ['paid_at', 'amount'], '-paid_at'));
    }

    public function showPayment(Payment $payment): JsonResponse
    {
        $this->authorize('invoices.view');

        return response()->json(['data' => $payment->load(['patient:id,file_number,first_name,last_name', 'receiver:id,name', 'account:id,name', 'allocations.invoice:id,number,total,status'])]);
    }

    public function storePayment(Request $request): JsonResponse
    {
        $this->authorize('payments.create');
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'patient_id' => ['required', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)],
            'amount' => ['required', 'numeric', 'gt:0', 'max:9999999'],
            'method' => ['required', Rule::in(Payment::METHODS)],
            // The cash box / bank account the money went into (optional; feeds account balances).
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
            'reference' => ['nullable', 'string', 'max:100'],
            'paid_at' => ['nullable', 'date', 'before_or_equal:now'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'invoice_ids' => ['nullable', 'array'],
            'invoice_ids.*' => ['integer'],
        ]);

        return response()->json(['data' => $this->billing->recordPayment($data, $request->user())], 201);
    }

    public function voidPayment(Request $request, Payment $payment): JsonResponse
    {
        $this->authorize('payments.void');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->billing->voidPayment($payment, $data['reason'], $request->user())]);
    }

    // ---------------- Patient account ----------------

    public function patientAccount(Patient $patient): JsonResponse
    {
        $this->authorize('invoices.view');

        return response()->json(['data' => $this->billing->patientSummary($patient)]);
    }

    public function patientStatement(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('invoices.view');
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return response()->json(['data' => $this->billing->statement($patient, $data['from'] ?? null, $data['to'] ?? null)]);
    }
}
