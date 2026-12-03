<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\InventoryItem;
use App\Models\StockMovement;
use App\Models\Supplier;
use App\Services\AuditLogger;
use App\Services\InventoryService;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Module "inventory": stock items, stock movements and suppliers. */
class InventoryController extends Controller
{
    use ListsResources;

    /** Products expiring within this many days are flagged. */
    public const EXPIRY_WARNING_DAYS = 60;

    public function __construct(protected InventoryService $inventory, protected AuditLogger $audit, protected TenantContext $tenant, protected BranchContext $branches) {}

    // ---------------- Items ----------------

    public function items(Request $request): JsonResponse
    {
        $this->authorize('inventory.view');
        $query = InventoryItem::query();
        $soon = now()->addDays(self::EXPIRY_WARNING_DAYS)->toDateString();
        if ($request->boolean('low')) {
            $query->where('is_active', true)->whereColumn('quantity', '<=', 'min_quantity');
        }
        if ($request->boolean('expiring')) {
            $query->where('is_active', true)->where('quantity', '>', 0)->whereNotNull('expires_on')->where('expires_on', '<=', $soon);
        }
        $page = $this->paginateList($request, $query, ['name', 'sku', 'barcode', 'category', 'brand'], ['category', 'is_active', 'unit', 'is_medication', 'is_product'], ['name', 'quantity', 'expires_on', 'updated_at'], 'name');

        $active = InventoryItem::where('is_active', true)->get(['quantity', 'average_cost', 'min_quantity', 'expires_on', 'is_product', 'sell_price']);
        $value = $active->sum(fn ($i) => intdiv(InventoryService::hundredths($i->quantity) * InventoryService::hundredths($i->average_cost) + 50, 100));
        $inStock = $active->filter(fn ($i) => (float) $i->quantity > 0 && $i->expires_on);

        return response()->json([...$page->toArray(), 'summary' => [
            'items' => $active->count(),
            'products' => $active->where('is_product', true)->count(),
            'low_stock' => $active->filter(fn ($i) => (float) $i->quantity <= (float) $i->min_quantity)->count(),
            'stock_value' => number_format($value / 100, 2, '.', ''),
            'expired' => $inStock->filter(fn ($i) => $i->expires_on->toDateString() < now()->toDateString())->count(),
            'expiring_soon' => $inStock->filter(fn ($i) => $i->expires_on->toDateString() <= $soon)->count(),
            'expiry_warning_days' => self::EXPIRY_WARNING_DAYS,
        ]]);
    }

    /** Products in stock in the current branch, for the invoice form. */
    public function sellable(Request $request): JsonResponse
    {
        $this->authorize('invoices.create');
        $items = InventoryItem::where('is_product', true)->where('is_active', true)->where('quantity', '>', 0)
            ->when(trim((string) $request->query('search', '')), fn ($q, $s) => $q->where(fn ($w) => $w->where('name', 'like', "%{$s}%")->orWhere('sku', $s)->orWhere('barcode', $s)))
            ->orderBy('name')->limit(50)
            ->get(['id', 'name', 'sku', 'barcode', 'brand', 'unit', 'quantity', 'sell_price', 'expires_on']);

        return response()->json(['data' => $items]);
    }

    public function categories(): JsonResponse
    {
        $this->authorize('inventory.view');

        return response()->json(['data' => InventoryItem::query()->whereNotNull('category')->distinct()->orderBy('category')->pluck('category')]);
    }

    public function storeItem(Request $request): JsonResponse
    {
        $this->authorize('inventory.manage');
        $item = InventoryItem::create($this->validatedItem($request));
        $this->audit->log('inventory_item.created', $item, $item->name);

        return response()->json(['data' => $item], 201);
    }

    /** Quantity and cost are not editable here: they only change through stock movements. */
    public function updateItem(Request $request, InventoryItem $item): JsonResponse
    {
        $this->authorize('inventory.manage');
        $original = $item->getAttributes();
        $item->update($this->validatedItem($request, $item));
        $this->audit->logChanges('inventory_item.updated', $item, $original);

        return response()->json(['data' => $item]);
    }

    // ---------------- Movements ----------------

    public function movements(Request $request): JsonResponse
    {
        $this->authorize('inventory.view');
        $query = StockMovement::with(['item:id,name,unit', 'supplier:id,name', 'creator:id,name', 'expense:id,number,status']);
        $this->whereLocalDateRange($request, $query, 'moved_at');

        return response()->json($this->paginateList($request, $query, ['reference', 'notes'], ['inventory_item_id', 'type', 'supplier_id', 'prescription_id'], ['moved_at'], '-moved_at'));
    }

    public function storeMovement(Request $request, InventoryItem $item): JsonResponse
    {
        $this->authorize('inventory.manage');
        $orgId = $this->tenant->id();
        $type = $request->input('type');
        $data = $request->validate([
            'type' => ['required', Rule::in(StockMovement::TYPES)],
            'quantity' => [$type === 'adjustment' ? 'nullable' : 'required', 'numeric', 'gt:0', 'max:9999999'],
            'counted_quantity' => [$type === 'adjustment' ? 'required' : 'nullable', 'numeric', 'min:0', 'max:9999999'],
            'unit_cost' => [$type === 'purchase' ? 'required' : 'nullable', 'numeric', 'min:0', 'max:9999999'],
            'supplier_id' => ['nullable', 'integer', Rule::exists('suppliers', 'id')->where('organization_id', $orgId)],
            'patient_id' => ['nullable', 'integer', Rule::exists('patients', 'id')->where('organization_id', $orgId)],
            'expires_on' => ['nullable', 'date'],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => [in_array($type, ['adjustment', 'waste'], true) ? 'required' : 'nullable', 'string', 'max:2000'],
            'record_expense' => ['sometimes', 'boolean'],
            'expense_category' => ['nullable', 'string', 'max:60'],
            'expense_method' => ['nullable', Rule::in(Expense::METHODS)],
            'cash_account_id' => ['nullable', 'integer', Rule::exists('cash_accounts', 'id')->where('organization_id', $orgId)->where('is_active', true)],
            'moved_on' => ['nullable', 'date', 'before_or_equal:today'],
        ], [
            'notes.required' => 'اذكر سبب التسوية أو التلف.',
        ]);
        if (! $item->is_active) {
            abort(422, 'الصنف موقوف.');
        }
        $movement = $this->inventory->move($item, $data, $request->user());

        return response()->json(['data' => $movement->load('item'), 'item' => $item->fresh()], 201);
    }

    // ---------------- Suppliers ----------------

    public function suppliers(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('suppliers.manage') || $user->hasPermission('inventory.manage') || $user->hasPermission('expenses.manage'), 403);

        return response()->json($this->paginateList($request, Supplier::query(), ['name', 'contact_person', 'phone', 'supplies'], ['is_active'], ['name', 'created_at'], 'name'));
    }

    public function storeSupplier(Request $request): JsonResponse
    {
        $this->authorize('suppliers.manage');
        $supplier = Supplier::create($this->validatedSupplier($request));
        $this->audit->log('supplier.created', $supplier, $supplier->name);

        return response()->json(['data' => $supplier], 201);
    }

    public function updateSupplier(Request $request, Supplier $supplier): JsonResponse
    {
        $this->authorize('suppliers.manage');
        $original = $supplier->getAttributes();
        $supplier->update($this->validatedSupplier($request, $supplier));
        $this->audit->logChanges('supplier.updated', $supplier, $original);

        return response()->json(['data' => $supplier]);
    }

    // ------------------------------------------------------------------

    protected function validatedItem(Request $request, ?InventoryItem $item = null): array
    {
        $req = $item ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:150'],
            'sku' => ['nullable', 'string', 'max:50', Rule::unique('inventory_items', 'sku')->where('organization_id', $this->tenant->id())->where('branch_id', $item?->branch_id ?? $this->branches->current())->ignore($item?->id)],
            'barcode' => ['nullable', 'string', 'max:60'],
            'category' => ['nullable', 'string', 'max:60'],
            'brand' => ['nullable', 'string', 'max:80'],
            'is_product' => ['sometimes', 'boolean'],
            'expires_on' => ['nullable', 'date'],
            'unit' => [$req, Rule::in(InventoryItem::UNITS)],
            'min_quantity' => ['sometimes', 'numeric', 'min:0', 'max:9999999'],
            'is_active' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_medication' => ['sometimes', 'boolean'],
            'sell_price' => [$request->boolean('is_product') ? 'required' : 'nullable', 'numeric', 'min:0', 'max:9999999'],
        ], [
            'sell_price.required' => 'حدد سعر البيع للمنتج.',
        ]);
    }

    protected function validatedSupplier(Request $request, ?Supplier $supplier = null): array
    {
        return $request->validate([
            'name' => [$supplier ? 'sometimes' : 'required', 'string', 'max:150'],
            'contact_person' => ['nullable', 'string', 'max:100'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:150'],
            'address' => ['nullable', 'string', 'max:255'],
            'supplies' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
