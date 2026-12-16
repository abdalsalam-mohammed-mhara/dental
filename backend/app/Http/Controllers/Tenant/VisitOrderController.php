<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\InventoryItem;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use App\Models\VisitOrder;
use App\Services\ClinicalAccess;
use App\Services\VisitOrderService;
use App\Support\Dental\Teeth;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Doctor work orders (what was done in a visit, sent to the desk).
 * - Doctors (medical_records.write) write orders for themselves and see their own.
 * - The desk (invoices.create) sees every order of the branch, imports and bills them, or cancels.
 */
class VisitOrderController extends Controller
{
    use ListsResources;

    public function __construct(protected VisitOrderService $orders, protected ClinicalAccess $access, protected TenantContext $tenant) {}

    /** Services and materials with their prices, for the doctor's order screen. */
    public function catalog(Request $request): JsonResponse
    {
        $this->authorizeAny($request, ['medical_records.write', 'invoices.create']);
        $services = Service::where('is_active', true)->orderBy('category')->orderBy('name')->get(['id', 'code', 'name', 'category', 'price', 'duration_minutes']);
        $products = $this->tenant->organization()->hasModule('inventory')
            ? InventoryItem::where('is_product', true)->where('is_active', true)->where('quantity', '>', 0)->orderBy('name')->get(['id', 'name', 'brand', 'unit', 'quantity', 'sell_price'])
            : collect();

        return response()->json(['data' => ['services' => $services, 'products' => $products, 'teeth' => Teeth::palmer()]]);
    }

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->authorizeAny($request, ['medical_records.write', 'invoices.create']);
        $query = VisitOrder::with(['items', 'doctor:id,name', 'patient:id,file_number,first_name,last_name', 'invoice:id,number,status']);
        if (! $user->hasPermission('invoices.create')) {
            $query->where('doctor_id', $user->id);
        }
        $this->whereLocalDateRange($request, $query, 'created_at');

        return response()->json($this->paginateList($request, $query, [], ['status', 'patient_id', 'doctor_id'], ['created_at'], '-created_at'));
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'patient_id' => ['required', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('user_type', 'staff')],
            'appointment_id' => ['nullable', 'integer'],
            'items' => ['nullable', 'array', 'max:60'],
            'items.*.service_id' => ['nullable', 'integer', 'required_without:items.*.inventory_item_id'],
            'items.*.inventory_item_id' => ['nullable', 'integer'],
            'items.*.teeth' => ['nullable', 'array', 'max:52'],
            'items.*.teeth.*' => ['string', Rule::in(Teeth::palmer())],
            'items.*.quantity' => ['nullable', 'numeric', 'min:0.01', 'max:9999'],
            'work_done' => ['nullable', 'string', 'max:5000'],
            'given' => ['nullable', 'string', 'max:5000'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $patient = Patient::findOrFail($data['patient_id']);

        // A doctor writes for himself; the desk / a manager may write for any doctor.
        if (! empty($data['doctor_id']) && $data['doctor_id'] !== $user->id) {
            $this->authorize('appointments.manage');
            $doctor = User::findOrFail($data['doctor_id']);
        } else {
            $this->authorize('medical_records.write');
            $doctor = $user;
            abort_unless(! empty($data['appointment_id']) || $this->access->canView($user, $patient), 403, 'ليس من مرضاك؛ أرسل الطلب من موعده.');
        }

        return response()->json(['data' => $this->orders->create($patient, $doctor, $data, $user)], 201);
    }

    public function show(Request $request, VisitOrder $order): JsonResponse
    {
        $this->ensureVisible($request, $order);

        return response()->json(['data' => $this->orders->load($order)]);
    }

    public function cancel(Request $request, VisitOrder $order): JsonResponse
    {
        $this->ensureVisible($request, $order);
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->orders->cancel($order, $data['reason'], $request->user())]);
    }

    protected function ensureVisible(Request $request, VisitOrder $order): void
    {
        $user = $request->user();
        abort_unless($user->hasPermission('invoices.create') || $order->doctor_id === $user->id, 404);
    }

    protected function authorizeAny(Request $request, array $permissions): void
    {
        abort_unless(collect($permissions)->contains(fn ($p) => $request->user()->hasPermission($p)), 403);
    }
}
