<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\InventoryItem;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\TreatmentPlan;
use App\Models\User;
use App\Services\AllergyChecker;
use App\Services\AuditLogger;
use App\Services\ClinicalAccess;
use App\Services\PharmacyService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Pharmacy (module: pharmacy).
 *
 * - prescriptions.write: doctors prescribe for patients whose record they may write (ClinicalAccess).
 * - pharmacy.manage: the pharmacist sees all prescriptions and dispenses stocked lines.
 * - A prescription is medical data: others never see it; doctors limited to their own patients
 *   see only those patients' prescriptions.
 */
class PharmacyController extends Controller
{
    use ListsResources;

    public function __construct(protected PharmacyService $pharmacy, protected ClinicalAccess $access, protected TenantContext $tenant, protected AllergyChecker $allergies, protected AuditLogger $audit) {}

    /** Stocked medicines for the prescription form and the pharmacy shelf view. */
    public function medicines(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('pharmacy.manage') || $user->hasPermission('prescriptions.write'), 403);
        $query = InventoryItem::where('is_medication', true)->where('is_active', true);
        $page = $this->paginateList($request, $query, ['name', 'sku', 'category'], ['category'], ['name', 'quantity'], 'name');
        if (! $user->hasPermission('pharmacy.manage')) {
            $page->getCollection()->transform(fn (InventoryItem $i) => $i->only(['id', 'name', 'unit', 'quantity']));
        }

        return response()->json($page);
    }

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->authorizeAny($user);
        $query = Prescription::with(['patient:id,file_number,first_name,last_name', 'doctor:id,name', 'items:id,prescription_id,drug_name'])->withCount('items');
        $this->scopeOwn($query, $user);
        $this->whereLocalDateRange($request, $query, 'prescribed_at');
        if ($search = trim((string) $request->query('search', ''))) {
            $like = '%'.addcslashes($search, '%_\\').'%';
            $query->where(fn ($q) => $q->where('number', 'like', $like)
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('file_number', 'like', $like)));
            $request->query->remove('search');
        }

        return response()->json($this->paginateList($request, $query, [], ['status', 'patient_id', 'doctor_id'], ['prescribed_at', 'number'], '-prescribed_at'));
    }

    public function patientPrescriptions(Request $request, Patient $patient): JsonResponse
    {
        $user = $request->user();
        if (! $user->hasPermission('pharmacy.manage')) {
            $this->access->authorizeView($user, $patient, 'prescriptions.write');
        }

        $query = Prescription::with(['doctor:id,name', 'items'])->where('patient_id', $patient->id);
        if (! $user->hasPermission('pharmacy.manage')) {
            $this->access->scopeRecords($query, $user, $patient, 'doctor_id');
        }

        return response()->json(['data' => $query->orderByDesc('prescribed_at')->get()]);
    }

    public function show(Request $request, Prescription $prescription): JsonResponse
    {
        $user = $request->user();
        $this->authorizeAny($user);
        $prescription->load(['patient:id,file_number,first_name,last_name,gender,date_of_birth,phone,blood_type,allergies', 'doctor:id,name',
            'items.stockItem:id,name,unit,quantity,sell_price', 'dispenses:id,prescription_id,inventory_item_id,quantity,moved_at,created_by', 'dispenses.item:id,name,unit']);
        if (! $user->hasPermission('pharmacy.manage') && ! $this->access->canView($user, $prescription->patient)) {
            abort(404);
        }
        $prescription->patient?->makeVisible('allergies');

        return response()->json(['data' => [
            ...$prescription->toArray(),
            'allergy_conflicts' => $prescription->patient ? $this->allergies->conflicts($prescription->patient, $prescription->items->pluck('drug_name')->all()) : [],
            'can' => [
                'dispense' => $user->hasPermission('pharmacy.manage') && in_array($prescription->status, ['active', 'partial'], true),
                'bill' => $user->hasPermission('invoices.create') && $this->tenant->organization()->hasModule('billing'),
                'cancel' => $prescription->status === 'active' && ($user->hasPermission('pharmacy.manage') || $prescription->doctor_id === $user->id),
            ],
        ]]);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $user = $request->user();
        $this->access->authorizeWrite($user, $patient, 'prescriptions.write');
        $data = $request->validate([
            'notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1', 'max:30'],
            'items.*.inventory_item_id' => ['nullable', 'integer'],
            'items.*.drug_name' => ['nullable', 'string', 'max:150'],
            'items.*.dose' => ['nullable', 'string', 'max:60'],
            'items.*.frequency' => ['nullable', 'string', 'max:60'],
            'items.*.duration' => ['nullable', 'string', 'max:60'],
            'items.*.route' => ['nullable', 'string', 'max:30'],
            'items.*.quantity' => ['nullable', 'numeric', 'min:0.01', 'max:9999'],
            'items.*.instructions' => ['nullable', 'string', 'max:255'],
            'acknowledge_allergies' => ['sometimes', 'boolean'],
        ]);
        // A drug that matches a written allergy needs the prescriber's explicit confirmation.
        $stocked = InventoryItem::whereIn('id', collect($data['items'])->pluck('inventory_item_id')->filter())->pluck('name');
        $conflicts = $this->allergies->conflicts($patient, collect($data['items'])->pluck('drug_name')->merge($stocked)->filter()->unique()->values()->all());
        if ($conflicts && ! ($data['acknowledge_allergies'] ?? false)) {
            return response()->json([
                'message' => 'تنبيه حساسية: '.collect($conflicts)->pluck('drug')->implode('، ').' — راجع حساسية المريض قبل الحفظ.',
                'code' => 'allergy_conflict', 'conflicts' => $conflicts, 'allergies' => $patient->allergies,
            ], 409);
        }
        unset($data['acknowledge_allergies']);
        $data['doctor_id'] = $user->id; // the prescriber signs it

        $prescription = $this->pharmacy->create($patient, $data, $user);
        if ($conflicts) {
            $this->audit->log('prescription.allergy_overridden', $prescription, $prescription->number, [], ['drugs' => array_column($conflicts, 'drug')]);
        }

        return response()->json(['data' => $prescription->load('items')], 201);
    }

    public function dispense(Request $request, Prescription $prescription): JsonResponse
    {
        $this->authorize('pharmacy.manage');
        $data = $request->validate([
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.id' => ['required', 'integer'],
            'lines.*.quantity' => ['required', 'numeric', 'min:0', 'max:9999'],
            'bill' => ['sometimes', 'boolean'],
        ]);
        $bill = (bool) ($data['bill'] ?? false);
        if ($bill) {
            $this->authorize('invoices.create');
            abort_unless($this->tenant->organization()->hasModule('billing'), 403);
        }
        $out = $this->pharmacy->dispense($prescription, $data['lines'], $bill, $request->user());
        $show = $this->show($request, $out['prescription']->fresh())->getData(true);

        return response()->json(['data' => $show['data'], 'invoice' => $out['invoice']?->only(['id', 'number', 'total'])]);
    }

    public function cancel(Request $request, Prescription $prescription): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('pharmacy.manage') || ($user->hasPermission('prescriptions.write') && $prescription->doctor_id === $user->id), 403);
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $this->pharmacy->cancel($prescription, $data['reason']);

        return $this->show($request, $prescription->fresh());
    }

    // ------------------------------------------------------------------

    protected function authorizeAny(User $user): void
    {
        abort_unless($user->hasPermission('pharmacy.manage') || $user->hasPermission('prescriptions.write'), 403);
    }

    protected function scopeOwn(Builder $query, User $user): void
    {
        if ($user->hasPermission('pharmacy.manage') || $user->hasPermission('medical_records.view_all')) {
            return;
        }
        $query->where(fn ($q) => $q->where('doctor_id', $user->id)
            ->orWhereIn('patient_id', Appointment::select('patient_id')->where('doctor_id', $user->id))
            ->orWhereIn('patient_id', TreatmentPlan::select('patient_id')->where('doctor_id', $user->id)));
    }
}
