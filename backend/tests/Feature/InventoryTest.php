<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class InventoryTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $storekeeper;

    protected int $itemId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->storekeeper = $this->staff($this->org, 'inventory_manager');
        $this->actingAsUser($this->storekeeper);
        $this->itemId = $this->postJson('/api/v1/inventory-items', ['name' => 'قفازات', 'unit' => 'box', 'min_quantity' => 5, 'sku' => 'GLV'])->assertCreated()->json('data.id');
    }

    protected function move(array $data, ?int $item = null)
    {
        return $this->postJson('/api/v1/inventory-items/'.($item ?? $this->itemId).'/movements', $data);
    }

    public function test_purchases_reweight_average_cost_and_usage_cannot_go_negative(): void
    {
        $this->move(['type' => 'purchase', 'quantity' => 10, 'unit_cost' => 20])->assertCreated()->assertJsonPath('item.quantity', '10.00')->assertJsonPath('item.average_cost', '20.00');
        $this->move(['type' => 'purchase', 'quantity' => 10, 'unit_cost' => 30])->assertCreated()->assertJsonPath('item.average_cost', '25.00');

        $this->move(['type' => 'usage', 'quantity' => 4])->assertCreated()->assertJsonPath('data.quantity', '-4.00')->assertJsonPath('data.balance_after', '16.00');
        $this->move(['type' => 'usage', 'quantity' => 17])->assertUnprocessable()->assertJsonValidationErrors('quantity');
        $this->move(['type' => 'purchase', 'quantity' => 1])->assertUnprocessable()->assertJsonValidationErrors('unit_cost');

        // Waste and adjustments need a reason; adjustment records the counted difference.
        $this->move(['type' => 'waste', 'quantity' => 1])->assertUnprocessable()->assertJsonValidationErrors('notes');
        $this->move(['type' => 'adjustment', 'counted_quantity' => 14, 'notes' => 'جرد'])->assertCreated()->assertJsonPath('data.quantity', '-2.00')->assertJsonPath('item.quantity', '14.00');
        $this->move(['type' => 'adjustment', 'counted_quantity' => 14, 'notes' => 'جرد'])->assertUnprocessable();

        $this->getJson('/api/v1/inventory-items')->assertOk()
            ->assertJsonPath('summary.stock_value', '350.00') // 14 × 25
            ->assertJsonPath('summary.low_stock', 0);
        $this->getJson("/api/v1/stock-movements?filter[inventory_item_id]={$this->itemId}")->assertJsonCount(4, 'data');
    }

    public function test_low_stock_filter(): void
    {
        $other = $this->postJson('/api/v1/inventory-items', ['name' => 'بنج', 'unit' => 'bottle', 'min_quantity' => 2])->json('data.id');
        $this->move(['type' => 'purchase', 'quantity' => 10, 'unit_cost' => 1], $other);

        $this->getJson('/api/v1/inventory-items?low=1')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $this->itemId);
    }

    public function test_quantity_cannot_be_edited_directly(): void
    {
        $this->patchJson("/api/v1/inventory-items/{$this->itemId}", ['quantity' => 999, 'name' => 'قفازات طبية'])->assertOk()
            ->assertJsonPath('data.quantity', '0.00')->assertJsonPath('data.name', 'قفازات طبية');
    }

    public function test_purchase_can_record_the_expense_with_permission(): void
    {
        // The storekeeper cannot spend money.
        $this->move(['type' => 'purchase', 'quantity' => 2, 'unit_cost' => 10, 'record_expense' => true])->assertUnprocessable()->assertJsonValidationErrors('record_expense');
        $this->getJson('/api/v1/inventory-items')->assertJsonPath('data.0.quantity', '0.00'); // rolled back

        $this->actingAsUser($this->owner);
        $supplier = $this->postJson('/api/v1/suppliers', ['name' => 'مورد', 'supplies' => 'مواد'])->assertCreated()->json('data.id');
        $res = $this->move(['type' => 'purchase', 'quantity' => 3, 'unit_cost' => 12.5, 'record_expense' => true, 'supplier_id' => $supplier, 'expense_category' => 'مشتريات'])->assertCreated();
        $this->assertNotNull($res->json('data.expense_id'));
        $this->getJson('/api/v1/expenses')->assertJsonPath('data.0.amount', '37.50')->assertJsonPath('data.0.supplier_id', $supplier)->assertJsonPath('data.0.category', 'مشتريات');
    }

    public function test_permissions_isolation_and_module(): void
    {
        $doctor = $this->staff($this->org, 'doctor');
        $this->actingAsUser($doctor);
        $this->getJson('/api/v1/inventory-items')->assertForbidden();
        $this->getJson('/api/v1/suppliers')->assertForbidden();

        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->move(['type' => 'usage', 'quantity' => 1])->assertNotFound();
        $this->getJson('/api/v1/inventory-items')->assertJsonCount(0, 'data');

        $this->actingAsUser($this->owner($this->makeOrganization('dental_clinic', 'basic')));
        $this->getJson('/api/v1/inventory-items')->assertForbidden()->assertJsonPath('code', 'module_disabled');
    }
}
