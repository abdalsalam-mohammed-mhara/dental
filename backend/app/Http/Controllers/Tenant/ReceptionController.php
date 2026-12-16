<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\InventoryItem;
use App\Models\Patient;
use App\Models\PatientInsurance;
use App\Models\Payment;
use App\Models\Service;
use App\Models\VisitOrder;
use App\Services\AppointmentService;
use App\Services\BillingService;
use App\Services\DentalService;
use App\Services\InsuranceService;
use App\Services\VisitOrderService;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Reception desk (dental clinics): one screen where the front desk picks the doctor, the case
 * share, the patient and the treatments/products, then closes the visit in ONE transaction:
 * invoice (+ services / materials discounts), optional insurance claim, the patient's payments
 * (one receipt for treatments, one for materials) and an optional
 * follow-up appointment. Everything runs in the current branch; nothing is half-saved.
 */
class ReceptionController extends Controller
{
    /** How the patient pays at the desk. */
    public const PATIENT_METHODS = ['cash', 'card', 'bank_transfer', 'cheque'];

    /** Methods that go through a cash box / bank account; cash at the desk has none. */
    public const ACCOUNT_METHODS = ['card', 'bank_transfer', 'cheque'];

    public function __construct(
        protected BillingService $billing,
        protected AppointmentService $appointments,
        protected InsuranceService $insurance,
        protected DentalService $dental,
        protected VisitOrderService $visitOrders,
        protected TenantContext $tenant,
        protected BranchContext $branches,
    ) {}

    /** Active services (all, no paging) and the products in stock in the current branch. */
    public function catalog(): JsonResponse
    {
        $this->authorize('invoices.create');
        $services = Service::where('is_active', true)->orderBy('category')->orderBy('name')
            ->get(['id', 'code', 'name', 'category', 'price', 'duration_minutes']);
        $products = $this->tenant->organization()->hasModule('inventory')
            ? InventoryItem::where('is_product', true)->where('is_active', true)->where('quantity', '>', 0)->orderBy('name')
                ->get(['id', 'name', 'sku', 'barcode', 'brand', 'unit', 'quantity', 'sell_price', 'expires_on'])
            : collect();

        return response()->json(['data' => ['services' => $services, 'products' => $products]]);
    }

    /**
     * "Doctor notices": work the doctors finished that the desk has not billed yet —
     * completed treatment-plan procedures of doctors working in this branch, and visits marked
     * completed in this branch (last 14 days) with no valid invoice, and the work orders doctors
     * sent from their app (services on teeth + materials). A visit that has an order shows as the order.
     */
    public function notices(): JsonResponse
    {
        $this->authorize('invoices.create');
        $branch = $this->branches->current();
        $notices = collect();

        if ($this->tenant->organization()->hasModule('dental_chart')) {
            $items = $this->dental->unbilledQuery()
                ->when($branch, fn ($q) => $q->whereHas('plan.doctor.branches', fn ($b) => $b->where('branches.id', $branch)))
                ->with(['plan:id,title,doctor_id', 'plan.doctor:id,name', 'completer:id,name'])
                ->orderByDesc('completed_at')->limit(100)->get();
            $patients = Patient::whereIn('id', $items->pluck('patient_id')->unique())->get(['id', 'file_number', 'first_name', 'last_name', 'phone', 'gender', 'date_of_birth'])->keyBy('id');
            foreach ($items as $i) {
                if (! $patients->has($i->patient_id)) {
                    continue;
                }
                $notices->push([
                    'type' => 'procedure',
                    'key' => 'p'.$i->id,
                    'at' => $i->completed_at?->toIso8601String(),
                    'patient' => $patients[$i->patient_id],
                    'doctor' => $i->plan?->doctor ? ['id' => $i->plan->doctor->id, 'name' => $i->plan->doctor->name] : null,
                    'procedure' => [
                        'id' => $i->id, 'service_id' => $i->service_id, 'description' => $i->description, 'tooth' => $i->tooth,
                        'surfaces' => $i->surfaces, 'price' => $i->price, 'discount' => $i->discount, 'total' => $i->total,
                    ],
                    'title' => $i->description,
                    'by' => $i->completer?->name,
                ]);
            }
        }

        $orders = VisitOrder::where('status', 'sent')
            ->when($branch, fn ($q) => $q->where(fn ($w) => $w->where('branch_id', $branch)->orWhereNull('branch_id')))
            ->with(['items', 'doctor:id,name', 'patient:id,file_number,first_name,last_name,phone,gender,date_of_birth', 'appointment:id,starts_at,started_at,finished_at'])
            ->latest('id')->limit(100)->get();
        foreach ($orders as $o) {
            if (! $o->patient) {
                continue;
            }
            $notices->push([
                'type' => 'order',
                'key' => 'o'.$o->id,
                'at' => $o->created_at?->toIso8601String(),
                'patient' => $o->patient,
                'doctor' => $o->doctor ? ['id' => $o->doctor->id, 'name' => $o->doctor->name] : null,
                'appointment_id' => $o->appointment_id,
                'visit_order_id' => $o->id,
                'order' => [
                    'id' => $o->id, 'work_done' => $o->work_done, 'given' => $o->given, 'notes' => $o->notes,
                    'started_at' => $o->appointment?->started_at?->toIso8601String(),
                    'finished_at' => $o->appointment?->finished_at?->toIso8601String(),
                    'items' => $o->items->map(fn ($i) => [
                        'kind' => $i->kind, 'service_id' => $i->service_id, 'inventory_item_id' => $i->inventory_item_id,
                        'description' => $i->description, 'teeth' => $i->teeth ?? [], 'quantity' => (float) $i->quantity, 'unit_price' => $i->unit_price,
                    ])->values(),
                ],
                'title' => $o->items->pluck('description')->implode('، ') ?: ($o->work_done ? mb_substr($o->work_done, 0, 80) : 'طلب الطبيب'),
                'by' => $o->doctor?->name,
            ]);
        }

        if ($this->tenant->organization()->hasModule('appointments')) {
            $visits = Appointment::where('status', 'completed')->where('starts_at', '>=', now()->subDays(14))
                ->whereDoesntHave('invoices', fn ($q) => $q->where('status', '!=', 'void'))
                ->whereDoesntHave('visitOrder')
                ->with(['patient:id,file_number,first_name,last_name,phone,gender,date_of_birth', 'doctor:id,name', 'service:id,name,price,duration_minutes'])
                ->orderByDesc('starts_at')->limit(100)->get();
            foreach ($visits as $a) {
                if (! $a->patient) {
                    continue;
                }
                $notices->push([
                    'type' => 'visit',
                    'key' => 'a'.$a->id,
                    'at' => $a->starts_at?->toIso8601String(),
                    'patient' => $a->patient,
                    'doctor' => $a->doctor ? ['id' => $a->doctor->id, 'name' => $a->doctor->name] : null,
                    'appointment_id' => $a->id,
                    'service' => $a->service,
                    'title' => $a->service?->name,
                    'by' => $a->doctor?->name,
                ]);
            }
        }

        return response()->json(['data' => $notices->sortByDesc('at')->values()]);
    }

    /** Today's floor in the current branch: patients waiting (arrived) and in session, with timers. */
    public function board(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('invoices.create') || $user->hasPermission('appointments.manage'), 403);
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $today = CarbonImmutable::now($tz);
        $rows = Appointment::whereIn('status', ['arrived', 'in_progress', 'completed'])
            ->whereBetween('starts_at', [$today->startOfDay()->utc(), $today->endOfDay()->utc()])
            ->with(['patient:id,file_number,first_name,last_name,phone', 'doctor:id,name', 'service:id,name', 'visitOrder:id,appointment_id,status'])
            ->orderBy('starts_at')->get();

        return response()->json(['data' => [
            'waiting' => $rows->where('status', 'arrived')->values(),
            'in_progress' => $rows->where('status', 'in_progress')->values(),
            'finished' => $rows->where('status', 'completed')->values(),
        ]]);
    }

    /** Close the visit: invoice + (insurance claim) + (payment) + (follow-up) in one go. */
    public function checkout(Request $request): JsonResponse
    {
        $this->authorize('invoices.create');
        $orgId = $this->tenant->id();
        $rate = 'نسبة الطبيب من 35% إلى 70% بخطوات 5%.';
        $data = $request->validate([
            'doctor_id' => ['required', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('user_type', 'staff')],
            'commission_rate' => ['required', 'integer', 'between:35,70', 'multiple_of:5'],
            'patient_id' => ['required', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'treated_on' => ['required', 'date_format:Y-m-d'],
            'appointment_id' => ['nullable', 'integer', Rule::exists('appointments', 'id')->where('organization_id', $orgId)->where('patient_id', $request->input('patient_id'))],
            // The doctor's work order imported into this checkout: marked billed with the invoice.
            'visit_order_id' => ['nullable', 'integer'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.service_id' => ['nullable', 'integer'],
            'items.*.inventory_item_id' => ['nullable', 'integer', 'distinct'],
            'items.*.treatment_plan_item_id' => ['nullable', 'integer', 'distinct'],
            'items.*.quantity' => ['nullable', 'numeric', 'gt:0', 'max:1000'],
            'items.*.tooth_number' => ['nullable', 'string', 'max:10'],
            'services_discount' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'products_discount' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'coverage_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'patient_insurance_id' => ['nullable', 'required_unless:coverage_percent,null,0', 'integer'],
            // Insurance is not a way the patient pays: its part becomes a claim, the rest is paid by one of these.
            'method' => ['required', Rule::in(self::PATIENT_METHODS)],
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
            // Money is taken apart for treatments and for materials (one receipt each), so the
            // reports can follow services income and materials income/profit separately.
            'paid_services' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'paid_products' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'follow_up_at' => ['nullable', 'date'],
            'instructions' => ['nullable', 'string', 'max:2000'],
        ], [
            'doctor_id.required' => 'اختر الطبيب.',
            'commission_rate.required' => 'حدد نسبة الطبيب لهذه الحالة.',
            'commission_rate.integer' => $rate, 'commission_rate.between' => $rate, 'commission_rate.multiple_of' => $rate,
            'patient_id.required' => 'اختر المريض.',
            'treated_on.required' => 'يجب اختيار التاريخ قبل تسجيل العلاج.',
            'items.required' => 'أضف علاجاً أو مادة واحدة على الأقل.',
            'patient_insurance_id.required_unless' => 'اختر بوليصة تأمين المريض لاحتساب التغطية.',
        ]);

        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $day = CarbonImmutable::parse($data['treated_on'], $tz);
        if ($day->startOfDay()->isAfter(CarbonImmutable::now($tz)->startOfDay())) {
            throw ValidationException::withMessages(['treated_on' => 'لا يُسجَّل علاج بتاريخ مستقبلي.']);
        }
        // Clinic wall-clock time, like every appointment.
        if (! empty($data['follow_up_at']) && ! CarbonImmutable::parse($data['follow_up_at'], $tz)->isFuture()) {
            throw ValidationException::withMessages(['follow_up_at' => 'موعد المتابعة يجب أن يكون في المستقبل.']);
        }

        $items = [];
        foreach ($data['items'] as $i => $item) {
            $kinds = array_filter([$item['service_id'] ?? null, $item['inventory_item_id'] ?? null, $item['treatment_plan_item_id'] ?? null]);
            if (count($kinds) !== 1) {
                throw ValidationException::withMessages(["items.$i" => 'كل بند إما علاج أو مادة أو إجراء من الخطة.']);
            }
            // Catalog prices only: the desk does not change prices here.
            $items[$i] = array_filter([
                'service_id' => $item['service_id'] ?? null,
                'inventory_item_id' => $item['inventory_item_id'] ?? null,
                'treatment_plan_item_id' => $item['treatment_plan_item_id'] ?? null,
                'quantity' => empty($item['treatment_plan_item_id']) ? ($item['quantity'] ?? 1) : null,
                'tooth_number' => empty($item['service_id']) ? null : ($item['tooth_number'] ?? null),
            ], fn ($v) => $v !== null && $v !== '');
            if (! empty($item['service_id']) && ! Service::whereKey($item['service_id'])->where('is_active', true)->exists()) {
                throw ValidationException::withMessages(["items.$i.service_id" => 'الخدمة غير موجودة أو موقوفة.']);
            }
        }

        $coverage = (float) ($data['coverage_percent'] ?? 0);
        $paidServices = BillingService::cents($data['paid_services'] ?? 0);
        $paidProducts = BillingService::cents($data['paid_products'] ?? 0);
        $paid = $paidServices + $paidProducts;
        $user = $request->user();
        if ($coverage > 0) {
            $this->authorize('insurance.manage');
            abort_unless($this->tenant->organization()->hasModule('insurance'), 403, 'التأمين غير مفعل في باقة مؤسستك.');
        }
        if ($paid > 0) {
            $this->authorize('payments.create');
        }
        if (! empty($data['follow_up_at'])) {
            $this->authorize('appointments.manage');
        }

        $result = DB::transaction(function () use ($data, $items, $day, $tz, $coverage, $paidServices, $paidProducts, $user) {
            $invoice = $this->billing->createInvoice([
                'patient_id' => $data['patient_id'],
                'doctor_id' => $data['doctor_id'],
                'commission_rate' => $data['commission_rate'],
                'appointment_id' => $data['appointment_id'] ?? null,
                'issued_at' => $day->isSameDay(CarbonImmutable::now($tz)) ? now() : $day->setTime(12, 0)->utc(),
                'services_discount' => $data['services_discount'] ?? 0,
                'products_discount' => $data['products_discount'] ?? 0,
                'notes' => $data['instructions'] ?? null,
                'apply_credit' => true,
                'items' => $items,
            ], $user);
            if (! empty($data['visit_order_id'])) {
                $this->visitOrders->markBilled((int) $data['visit_order_id'], (int) $invoice->patient_id, $invoice->id);
            }

            $kindTotal = fn (string $kind) => $invoice->items->where('kind', $kind)->sum(fn ($i) => BillingService::cents($i->total));
            $servicesNet = $kindTotal('service');
            $productsNet = $kindTotal('product');
            $servicesDue = $servicesNet + BillingService::cents($invoice->tax_services);
            $productsDue = $productsNet + BillingService::cents($invoice->tax) - BillingService::cents($invoice->tax_services);

            // Insurance covers the treatments, not the materials sold.
            $claim = null;
            if ($coverage > 0) {
                $policy = PatientInsurance::with('company')->find($data['patient_insurance_id']);
                if (! $policy || $policy->patient_id !== $invoice->patient_id || ! $policy->company?->is_active) {
                    throw ValidationException::withMessages(['patient_insurance_id' => 'البوليصة ليست لهذا المريض أو شركتها موقوفة.']);
                }
                $amount = intdiv($servicesNet * (int) round($coverage * 100) + 5000, 10000);
                $balance = BillingService::cents($invoice->total) - BillingService::cents($invoice->paid_amount);
                $amount = min($amount, $balance);
                if ($amount > 0) {
                    $claim = $this->insurance->create($invoice, $policy, ['claimed_amount' => BillingService::money($amount), 'notes' => 'نسبة التغطية '.$coverage.'% من العلاجات'], $user);
                }
            }
            $claimed = $claim ? BillingService::cents($claim->claimed_amount) : 0;

            if ($paidServices > max(0, $servicesDue - $claimed)) {
                throw ValidationException::withMessages(['paid_services' => 'المدفوع للعلاجات أكبر من المستحق عليها ('.BillingService::money(max(0, $servicesDue - $claimed)).').']);
            }
            if ($paidProducts > $productsDue) {
                throw ValidationException::withMessages(['paid_products' => 'المدفوع للمواد أكبر من قيمتها ('.BillingService::money($productsDue).').']);
            }
            $invoice->refresh();
            $due = BillingService::cents($invoice->total) - BillingService::cents($invoice->paid_amount) - $claimed;
            if ($paidServices + $paidProducts > $due) {
                // The patient's earlier credit already paid part of this invoice.
                throw ValidationException::withMessages(['paid_services' => 'المدفوع أكبر من المتبقي على المريض بعد رصيده السابق ('.BillingService::money(max(0, $due)).').']);
            }

            $receipt = fn (int $amount, string $kind, string $label) => $amount > 0 ? $this->billing->recordPayment([
                'patient_id' => $invoice->patient_id, 'amount' => BillingService::money($amount), 'method' => $data['method'],
                'cash_account_id' => in_array($data['method'], self::ACCOUNT_METHODS, true) ? ($data['cash_account_id'] ?? null) : null, 'invoice_ids' => [$invoice->id], 'applies_to' => $kind,
                'notes' => "تحصيل الاستقبال ({$label}) — فاتورة {$invoice->number}",
            ], $user) : null;
            $payments = array_values(array_filter([
                $receipt($paidServices, 'service', 'علاجات'),
                $receipt($paidProducts, 'product', 'مواد'),
            ]));

            $followUp = null;
            if (! empty($data['follow_up_at'])) {
                $followUp = $this->appointments->book([
                    'patient_id' => $invoice->patient_id, 'doctor_id' => $data['doctor_id'],
                    'starts_at' => $data['follow_up_at'], 'notes' => $data['instructions'] ?? 'موعد متابعة',
                ], $user);
            }

            return ['invoice' => $invoice->fresh(['items']), 'payments' => $payments, 'claim' => $claim, 'follow_up' => $followUp];
        });

        return response()->json(['data' => $result], 201);
    }
}
