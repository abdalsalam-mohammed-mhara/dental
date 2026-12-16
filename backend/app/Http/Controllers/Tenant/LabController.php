<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\LabOrder;
use App\Models\LabOrderItem;
use App\Models\LabTest;
use App\Models\Patient;
use App\Models\TreatmentPlan;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ClinicalAccess;
use App\Services\LabService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Laboratory (module: laboratory).
 *
 * - lab.manage (lab staff): catalog, all orders, sample collection, results, release, corrections.
 * - lab.view: list orders. Results are medical data: they are shown only to lab staff and to users
 *   who may open the patient's record (ClinicalAccess), so a doctor limited to own patients sees
 *   only those, and administrative staff see the order without results.
 * - Doctors order tests for patients whose record they may write.
 */
class LabController extends Controller
{
    use ListsResources;

    public function __construct(protected LabService $lab, protected ClinicalAccess $access, protected AuditLogger $audit, protected TenantContext $tenant) {}

    // ---------------- Catalog ----------------

    public function tests(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('lab.view') || $request->user()->hasPermission('lab.manage'), 403);
        $query = LabTest::query();
        if (! $request->boolean('all')) {
            $query->where('is_active', true);
        }

        return response()->json($this->paginateList($request, $query, ['name', 'code', 'category'], ['category', 'is_active'], ['name', 'price', 'category'], 'name'));
    }

    public function storeTest(Request $request): JsonResponse
    {
        $this->authorize('lab.manage');
        $test = LabTest::create($this->validatedTest($request));
        $this->audit->log('lab_test.created', $test, $test->name);

        return response()->json(['data' => $test], 201);
    }

    public function updateTest(Request $request, LabTest $test): JsonResponse
    {
        $this->authorize('lab.manage');
        $original = $test->getAttributes();
        $test->update($this->validatedTest($request, $test));
        $this->audit->logChanges('lab_test.updated', $test, $original);

        return response()->json(['data' => $test]);
    }

    // ---------------- Orders ----------------

    public function orders(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('lab.view') || $user->hasPermission('lab.manage'), 403);
        $query = LabOrder::with(['patient:id,file_number,first_name,last_name', 'doctor:id,name', 'items:id,lab_order_id,name,result_value'])
            ->withCount('items');
        $this->scopeOwn($query, $user);
        $this->whereLocalDateRange($request, $query, 'ordered_at');
        if ($search = trim((string) $request->query('search', ''))) {
            $like = '%'.addcslashes($search, '%_\\').'%';
            $query->where(fn ($q) => $q->where('number', 'like', $like)->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('file_number', 'like', $like)));
            $request->query->remove('search');
        }

        $page = $this->paginateList($request, $query, [], ['status', 'priority', 'patient_id', 'doctor_id', 'branch_id'], ['ordered_at', 'number'], '-ordered_at');
        $page->getCollection()->transform(fn (LabOrder $o) => $this->listRow($o));

        return response()->json($page);
    }

    public function patientOrders(Request $request, Patient $patient): JsonResponse
    {
        $user = $request->user();
        if (! $user->hasPermission('lab.manage')) {
            $this->access->authorizeView($user, $patient, 'lab.view');
        }
        $query = LabOrder::with(['doctor:id,name', 'items'])->where('patient_id', $patient->id);
        if (! $user->hasPermission('lab.manage')) {
            $this->access->scopeRecords($query, $user, $patient, 'doctor_id');
        }
        $orders = $query->orderByDesc('ordered_at')->get();

        return response()->json(['data' => $orders]);
    }

    public function show(Request $request, LabOrder $order): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('lab.view') || $user->hasPermission('lab.manage'), 403);
        $order->load(['patient:id,file_number,first_name,last_name,gender,date_of_birth,phone', 'doctor:id,name', 'completer:id,name', 'creator:id,name', 'items.resulter:id,name', 'invoice:id,number,status']);
        $clinical = $this->canSeeResults($user, $order);
        abort_unless($clinical || ! $this->limitedToOwn($user), 404); // own-patient doctors never learn of others' orders

        $data = $order->toArray();
        if (! $clinical) {
            $data['clinical_notes'] = null;
            $data['items'] = $order->items->map(fn ($i) => $i->only(['id', 'name', 'price']))->all();
        }

        return response()->json(['data' => [
            ...$data,
            'can' => [
                'results' => $clinical,
                'manage' => $user->hasPermission('lab.manage'),
                'cancel' => $order->isOpen() && ($user->hasPermission('lab.manage') || $order->doctor_id === $user->id),
                'bill' => $order->status !== 'cancelled' && $user->hasPermission('invoices.create') && $this->tenant->organization()->hasModule('billing')
                    && (! $order->invoice || $order->invoice->status === 'void'),
            ],
        ]]);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $user = $request->user();
        if (! $user->hasPermission('lab.manage')) {
            $this->access->authorizeWrite($user, $patient, 'lab.view');
        }
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'test_ids' => ['required', 'array', 'min:1', 'max:50'],
            'test_ids.*' => ['integer'],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('is_active', true)->where('user_type', 'staff')],
            'priority' => ['nullable', Rule::in(['routine', 'urgent'])],
            'clinical_notes' => ['nullable', 'string', 'max:2000'],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
        ]);
        // A doctor ordering for their patient is the ordering doctor.
        if (! $user->hasPermission('lab.manage')) {
            $data['doctor_id'] = $user->id;
        }

        return response()->json(['data' => $this->lab->create($patient, $data, $user)], 201);
    }

    public function collect(Request $request, LabOrder $order): JsonResponse
    {
        $this->authorize('lab.manage');

        return response()->json(['data' => $this->lab->collect($order, $request->user())]);
    }

    public function saveResults(Request $request, LabOrder $order): JsonResponse
    {
        $this->authorize('lab.manage');
        $data = $request->validate([
            'results' => ['required', 'array', 'min:1'],
            'results.*.id' => ['required', 'integer'],
            'results.*.value' => ['nullable', 'string', 'max:255'],
            'results.*.flag' => ['nullable', Rule::in(LabOrder::FLAGS)],
            'results.*.notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $this->lab->saveResults($order, $data['results'], $request->user());

        return $this->show($request, $order->fresh());
    }

    public function complete(Request $request, LabOrder $order): JsonResponse
    {
        $this->authorize('lab.manage');
        $this->lab->complete($order, $request->user());

        return $this->show($request, $order->fresh());
    }

    public function amend(Request $request, LabOrder $order, int $item): JsonResponse
    {
        $this->authorize('lab.manage');
        $data = $request->validate([
            'value' => ['required', 'string', 'max:255'],
            'flag' => ['nullable', Rule::in(LabOrder::FLAGS)],
            'notes' => ['nullable', 'string', 'max:1000'],
            'reason' => ['required', 'string', 'max:255'],
        ]);
        $this->lab->amend($order, LabOrderItem::where('lab_order_id', $order->id)->findOrFail($item), $data, $request->user());

        return $this->show($request, $order->fresh());
    }

    public function cancel(Request $request, LabOrder $order): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('lab.manage') || ($user->hasPermission('lab.view') && $order->doctor_id === $user->id), 403);
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $this->lab->cancel($order, $data['reason'], $user);

        return $this->show($request, $order->fresh());
    }

    public function bill(Request $request, LabOrder $order): JsonResponse
    {
        $this->authorize('invoices.create');
        abort_unless($this->tenant->organization()->hasModule('billing'), 403);

        return response()->json(['data' => $this->lab->bill($order, $request->user())], 201);
    }

    // ------------------------------------------------------------------

    protected function limitedToOwn(User $user): bool
    {
        return ! $user->hasPermission('lab.manage') && ! $user->hasPermission('medical_records.view_all') && $user->hasPermission('medical_records.view_own');
    }

    protected function canSeeResults(User $user, LabOrder $order): bool
    {
        return $user->hasPermission('lab.manage') || $this->access->canView($user, $order->patient);
    }

    /** Doctors limited to their own patients list only orders of patients they treat. */
    protected function scopeOwn(Builder $query, User $user): void
    {
        if (! $this->limitedToOwn($user)) {
            return;
        }
        $query->where(fn ($q) => $q->where('doctor_id', $user->id)
            ->orWhereIn('patient_id', Appointment::select('patient_id')->where('doctor_id', $user->id))
            ->orWhereIn('patient_id', TreatmentPlan::select('patient_id')->where('doctor_id', $user->id)));
    }

    protected function listRow(LabOrder $o): array
    {
        return [
            ...$o->only(['id', 'number', 'status', 'priority', 'ordered_at', 'completed_at', 'invoice_id', 'items_count']),
            'patient' => $o->patient,
            'doctor' => $o->doctor,
            'tests' => $o->items->pluck('name')->all(),
            'resulted_count' => $o->items->whereNotNull('result_value')->count(),
        ];
    }

    protected function validatedTest(Request $request, ?LabTest $test = null): array
    {
        $req = $test ? 'sometimes' : 'required';

        return $request->validate([
            'code' => ['nullable', 'alpha_dash', 'max:30', Rule::unique('lab_tests', 'code')->where('organization_id', $this->tenant->id())->ignore($test?->id)],
            'name' => [$req, 'string', 'max:150'],
            'category' => ['nullable', 'string', 'max:60'],
            'sample_type' => ['nullable', 'string', 'max:40'],
            'unit' => ['nullable', 'string', 'max:30'],
            'reference_range' => ['nullable', 'string', 'max:120'],
            'price' => [$req, 'numeric', 'min:0', 'max:9999999'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
