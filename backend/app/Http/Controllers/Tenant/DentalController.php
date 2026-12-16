<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\DentalChartEntry;
use App\Models\Patient;
use App\Models\TreatmentPlan;
use App\Models\TreatmentPlanItem;
use App\Services\ClinicalAccess;
use App\Services\DentalService;
use App\Support\Dental\Teeth;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Dental chart and treatment plans (module: dental_chart).
 * Every action checks the module permission AND the clinical-access rule for the patient
 * (see ClinicalAccess), so a doctor limited to own patients cannot open someone else's chart.
 */
class DentalController extends Controller
{
    public function __construct(
        protected DentalService $dental,
        protected ClinicalAccess $access,
        protected TenantContext $tenant,
    ) {}

    // ---------------- Chart ----------------

    public function chart(Request $request, Patient $patient): JsonResponse
    {
        $this->access->authorizeView($request->user(), $patient, 'dental_chart.view');

        $query = DentalChartEntry::with(['recorder:id,name'])->where('patient_id', $patient->id);
        $entries = $this->access->scopeRecords($query, $request->user(), $patient, 'recorded_by')
            ->orderByDesc('recorded_at')->orderByDesc('id')->get();

        return response()->json(['data' => [
            'entries' => $entries,
            'full_record' => $this->access->seesFullRecord($request->user(), $patient),
            'can_write' => $this->canWrite($request, $patient),
        ]]);
    }

    public function storeFinding(Request $request, Patient $patient): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $patient, 'dental_chart.manage');
        $data = $request->validate([
            'tooth' => ['required', 'string', Rule::in(Teeth::all())],
            'condition' => ['required', Rule::in(Teeth::CONDITIONS)],
            'surfaces' => ['nullable'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'recorded_at' => ['nullable', 'date', 'before_or_equal:now'],
        ]);

        return response()->json(['data' => $this->dental->addFinding($patient, $data, $request->user())], 201);
    }

    public function resolveFinding(Request $request, DentalChartEntry $entry): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $entry->patient, 'dental_chart.manage');

        return response()->json(['data' => $this->dental->resolveFinding($entry, $request->user())]);
    }

    public function voidFinding(Request $request, DentalChartEntry $entry): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $entry->patient, 'dental_chart.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->dental->voidFinding($entry, $data['reason'], $request->user())]);
    }

    // ---------------- Plans ----------------

    public function plans(Request $request, Patient $patient): JsonResponse
    {
        $this->access->authorizeView($request->user(), $patient, 'dental_chart.view');

        $query = TreatmentPlan::with(['doctor:id,name', 'items:id,treatment_plan_id,tooth,surfaces,status,description'])->where('patient_id', $patient->id);
        $plans = $this->access->scopeRecords($query, $request->user(), $patient, 'doctor_id')->latest('id')->get()
            ->map(fn (TreatmentPlan $p) => [...$p->toArray(), 'totals' => $this->dental->totals($p)]);

        return response()->json(['data' => $plans, 'can_write' => $this->canWrite($request, $patient)]);
    }

    public function storePlan(Request $request, Patient $patient): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $patient, 'dental_chart.manage');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'doctor_id' => ['nullable', 'integer', $this->doctorRule()],
            'items' => ['nullable', 'array', 'max:100'],
            ...$this->itemRules('items.*.'),
        ]);
        $plan = $this->dental->createPlan($patient, $data, $request->user());

        return response()->json(['data' => $this->present($plan)], 201);
    }

    public function showPlan(Request $request, TreatmentPlan $plan): JsonResponse
    {
        $this->access->authorizeView($request->user(), $plan->patient, 'dental_chart.view');

        return response()->json(['data' => $this->present($plan), 'can_write' => $this->canWrite($request, $plan->patient)]);
    }

    public function updatePlan(Request $request, TreatmentPlan $plan): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $plan->patient, 'dental_chart.manage');
        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:150'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'doctor_id' => ['nullable', 'integer', $this->doctorRule()],
        ]);

        return response()->json(['data' => $this->present($this->dental->updatePlan($plan, $data))]);
    }

    public function acceptPlan(Request $request, TreatmentPlan $plan): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $plan->patient, 'dental_chart.manage');

        return response()->json(['data' => $this->present($this->dental->acceptPlan($plan))]);
    }

    public function cancelPlan(Request $request, TreatmentPlan $plan): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $plan->patient, 'dental_chart.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->present($this->dental->cancelPlan($plan, $data['reason']))]);
    }

    public function storeItem(Request $request, TreatmentPlan $plan): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $plan->patient, 'dental_chart.manage');
        $data = $request->validate($this->itemRules());
        $this->dental->addItem($plan, $data, $request->user());

        return response()->json(['data' => $this->present($plan)], 201);
    }

    public function updateItem(Request $request, TreatmentPlanItem $item): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $item->plan->patient, 'dental_chart.manage');
        $data = $request->validate($this->itemRules());
        $this->dental->updateItem($item, $data, $request->user());

        return response()->json(['data' => $this->present($item->plan)]);
    }

    public function destroyItem(Request $request, TreatmentPlanItem $item): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $item->plan->patient, 'dental_chart.manage');
        $plan = $item->plan;
        $this->dental->deleteItem($item);

        return response()->json(['data' => $this->present($plan)]);
    }

    public function completeItem(Request $request, TreatmentPlanItem $item): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $item->plan->patient, 'dental_chart.manage');
        $data = $request->validate([
            'appointment_id' => ['nullable', 'integer'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'result_condition' => ['nullable', Rule::in(Teeth::CONDITIONS)],
            'result_surfaces' => ['nullable'],
        ]);
        $this->dental->completeItem($item, $data, $request->user());

        return response()->json(['data' => $this->present($item->plan)]);
    }

    public function cancelItem(Request $request, TreatmentPlanItem $item): JsonResponse
    {
        $this->access->authorizeWrite($request->user(), $item->plan->patient, 'dental_chart.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $this->dental->cancelItem($item, $data['reason']);

        return response()->json(['data' => $this->present($item->plan)]);
    }

    // ---------------- Billing bridge ----------------

    /**
     * Completed procedures waiting for an invoice. Administrative view: service, tooth and
     * price only (no findings or notes), so reception can bill without clinical access.
     */
    public function unbilled(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('invoices.create');

        $items = $this->dental->unbilledQuery()->where('patient_id', $patient->id)
            ->with(['completer:id,name', 'plan:id,title,doctor_id'])
            ->orderBy('completed_at')->get()
            ->map(fn (TreatmentPlanItem $i) => [
                'id' => $i->id,
                'service_id' => $i->service_id,
                'description' => $i->description,
                'tooth' => $i->tooth,
                'surfaces' => $i->surfaces,
                'price' => $i->price,
                'discount' => $i->discount,
                'total' => $i->total,
                'completed_at' => $i->completed_at?->toIso8601String(),
                'completed_by' => $i->completer?->name,
                'plan_title' => $i->plan?->title,
                'doctor_id' => $i->plan?->doctor_id,
                'appointment_id' => $i->appointment_id,
            ]);

        return response()->json(['data' => $items]);
    }

    // ------------------------------------------------------------------

    protected function present(TreatmentPlan $plan): array
    {
        $plan->refresh()->load([
            'doctor:id,name', 'patient:id,file_number,first_name,last_name,phone',
            'items.service:id,name', 'items.completer:id,name', 'items.invoiceItem.invoice:id,number,status',
        ]);

        $items = $plan->items->map(function (TreatmentPlanItem $i) {
            $invoice = DentalService::isBilled($i) ? $i->invoiceItem->invoice : null;

            return [
                ...$i->makeHidden(['invoiceItem'])->toArray(),
                'billed' => $invoice !== null,
                'invoice' => $invoice ? ['id' => $invoice->id, 'number' => $invoice->number] : null,
            ];
        });

        return [...$plan->makeHidden('items')->toArray(), 'items' => $items, 'totals' => $this->dental->totals($plan)];
    }

    protected function canWrite(Request $request, Patient $patient): bool
    {
        $user = $request->user();

        return $user->hasPermission('dental_chart.manage') && $user->hasPermission('medical_records.write') && $this->access->canView($user, $patient);
    }

    protected function doctorRule()
    {
        return Rule::exists('users', 'id')->where('organization_id', $this->tenant->id())->where('user_type', 'staff');
    }

    /** @return array<string, list<mixed>> */
    protected function itemRules(string $prefix = ''): array
    {
        return [
            $prefix.'service_id' => ['nullable', 'integer'],
            $prefix.'chart_entry_id' => ['nullable', 'integer'],
            $prefix.'description' => ['nullable', 'string', 'max:255'],
            $prefix.'tooth' => ['nullable', 'string', 'max:2'],
            $prefix.'surfaces' => ['nullable'],
            $prefix.'phase' => ['nullable', 'integer', 'min:1', 'max:20'],
            $prefix.'price' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            $prefix.'discount' => ['nullable', 'numeric', 'min:0'],
            $prefix.'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
