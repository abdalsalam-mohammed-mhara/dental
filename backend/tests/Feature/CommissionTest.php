<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class CommissionTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected User $other;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->other = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->owner);
        $this->patchJson("/api/v1/staff/{$this->doctor->id}", ['commission_rate' => 40])->assertOk();
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
    }

    protected function invoice(array $items, array $data = [])
    {
        return $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'commission_rate' => 40, 'items' => $items, ...$data])->assertCreated();
    }

    /** A retail product with stock in the current branch. */
    protected function product(string $name = 'معجون أسنان', $sell = 100, $cost = 60, $qty = 5): int
    {
        $id = $this->postJson('/api/v1/inventory-items', ['name' => $name, 'unit' => 'piece', 'is_product' => true, 'sell_price' => $sell])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/inventory-items/{$id}/movements", ['type' => 'purchase', 'quantity' => $qty, 'unit_cost' => $cost, 'expires_on' => '2027-06-30'])->assertCreated();

        return $id;
    }

    protected function pay($amount, array $invoiceIds = [])
    {
        return $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => $amount, 'method' => 'cash', 'invoice_ids' => $invoiceIds ?: null])->assertCreated();
    }

    public function test_commission_is_earned_on_collected_money_with_the_case_rate(): void
    {
        $product = $this->product();
        // 200 treatment at the case rate 40% + a 100 product (no share), invoice discount 30 → total 270.
        $inv = $this->invoice([['description' => 'علاج عصب', 'unit_price' => 200], ['inventory_item_id' => $product]], ['discount' => 30])->json('data');
        $this->assertSame('40.00', $inv['commission_rate']);
        $this->assertSame('40.00', $inv['items'][0]['commission_rate']);
        $this->assertSame('0.00', $inv['items'][1]['commission_rate']);
        $this->assertSame('product', $inv['items'][1]['kind']);
        $this->assertSame('علاج عصب', $inv['items'][0]['description']); // lines keep the order they were entered in

        $this->pay(135, [$inv['id']]); // half paid

        // The doctor's old default rate plays no part any more.
        $this->patchJson("/api/v1/staff/{$this->doctor->id}", ['commission_rate' => 90])->assertOk();

        $r = $this->getJson('/api/v1/reports/commissions?from=2026-12-01&to=2026-12-31')->assertOk();
        // Half of the 200 line after its share of the discount (200 × 270/300 = 180) → 90 × 40% = 36.
        $r->assertJsonPath('data.doctors.0.doctor_id', $this->doctor->id)
            ->assertJsonPath('data.doctors.0.collected', '135.00')
            ->assertJsonPath('data.doctors.0.base', '90.00') // the product's part is not in the doctor's base
            ->assertJsonPath('data.doctors.0.commission', '36.00')
            ->assertJsonPath('data.total_commission', '36.00');

        // Next month: nothing collected yet.
        $this->getJson('/api/v1/reports/commissions?from=2027-01-01&to=2027-01-31')->assertJsonCount(0, 'data.doctors');
    }

    public function test_voided_receipt_removes_the_commission_and_tax_is_not_shared(): void
    {
        $inv = $this->invoice([['description' => 'حشوة', 'unit_price' => 100]], ['tax' => 10])->json('data');
        $payment = $this->pay(110, [$inv['id']])->json('data.id');
        $this->getJson('/api/v1/reports/commissions')->assertJsonPath('data.doctors.0.commission', '40.00'); // tax 10 excluded

        $this->postJson("/api/v1/payments/{$payment}/void", ['reason' => 'خطأ'])->assertOk();
        $this->getJson('/api/v1/reports/commissions')->assertJsonCount(0, 'data.doctors');
    }

    public function test_doctor_sees_only_own_commission_and_others_are_refused(): void
    {
        $this->invoice([['description' => 'x', 'unit_price' => 50]]);
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $this->other->id, 'commission_rate' => 50, 'items' => [['description' => 'y', 'unit_price' => 80]]])->assertCreated();
        $this->pay(130);

        $this->actingAsUser($this->other);
        $r = $this->getJson("/api/v1/reports/commissions?doctor_id={$this->doctor->id}")->assertOk();
        $r->assertJsonCount(1, 'data.doctors')->assertJsonPath('data.doctors.0.doctor_id', $this->other->id)->assertJsonPath('data.doctors.0.commission', '40.00');
        $this->assertCount(1, $r->json('data.lines'));

        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson('/api/v1/reports/commissions')->assertForbidden();

        // Another organization sees nothing of this one.
        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->getJson('/api/v1/reports/commissions')->assertJsonCount(0, 'data.doctors');
        $this->getJson("/api/v1/reports/commissions?doctor_id={$this->doctor->id}")->assertUnprocessable();
    }

    public function test_case_rate_is_required_with_a_doctor_between_35_and_70_in_steps_of_5(): void
    {
        $line = [['description' => 'x', 'unit_price' => 50]];
        $base = ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'items' => $line];
        $this->postJson('/api/v1/invoices', $base)->assertUnprocessable()->assertJsonValidationErrors('commission_rate');
        foreach ([30, 37, 75, 'abc'] as $bad) {
            $this->postJson('/api/v1/invoices', [...$base, 'commission_rate' => $bad])->assertUnprocessable()->assertJsonValidationErrors('commission_rate');
        }
        foreach ([35, 55, 70] as $ok) {
            $this->postJson('/api/v1/invoices', [...$base, 'commission_rate' => $ok])->assertCreated()->assertJsonPath('data.commission_rate', $ok.'.00');
        }
        // No doctor → no rate needed.
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => $line])->assertCreated()->assertJsonPath('data.commission_rate', null);
    }

    public function test_products_leave_stock_on_sale_come_back_on_void_and_are_reported_apart(): void
    {
        $product = $this->product('فرشاة', 30, 12, 5);
        $send = fn (array $items) => $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => $items]);

        // Not more than the branch has.
        $send([['inventory_item_id' => $product, 'quantity' => 6]])->assertUnprocessable()->assertJsonValidationErrors('items.0.quantity');

        // Sold at the sell price, with the cost kept for the profit report; stock goes down.
        $inv = $send([['description' => 'تنظيف', 'unit_price' => 100], ['inventory_item_id' => $product, 'quantity' => 2]])->assertCreated()->json('data');
        $this->assertSame('60.00', $inv['items'][1]['total']);
        $this->assertSame('12.00', $inv['items'][1]['unit_cost']);
        $this->getJson('/api/v1/inventory-items?filter[is_product]=1')->assertJsonPath('data.0.quantity', '3.00')
            ->assertJsonPath('data.0.purchase_price', '12.00')->assertJsonPath('data.0.expires_on', '2027-06-30');
        $this->getJson("/api/v1/stock-movements?filter[inventory_item_id]={$product}&filter[type]=sale")->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.quantity', '-2.00');

        $report = $this->getJson('/api/v1/reports/financial?from=2026-12-01&to=2026-12-31')->assertOk();
        $report->assertJsonPath('data.summary.services_revenue', '100.00')
            ->assertJsonPath('data.summary.products_revenue', '60.00')
            ->assertJsonPath('data.summary.products_cost', '24.00')
            ->assertJsonPath('data.summary.products_profit', '36.00')
            ->assertJsonPath('data.by_product.0.name', 'فرشاة');
        $this->assertFalse(collect($report->json('data.by_service'))->contains('name', 'فرشاة'));

        // Voiding the invoice puts the products back.
        $this->postJson("/api/v1/invoices/{$inv['id']}/void", ['reason' => 'خطأ'])->assertOk();
        $this->getJson('/api/v1/inventory-items?filter[is_product]=1')->assertJsonPath('data.0.quantity', '5.00');

        // The cashier sees the products of the branch without inventory rights; another branch's stock is not sellable.
        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson('/api/v1/sellable-products')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/inventory-items')->assertForbidden();
    }

    public function test_commission_rate_is_hidden_from_staff_without_pay_rights(): void
    {
        $this->getJson('/api/v1/staff')->assertOk()->assertJsonPath('data.0.commission_rate', null);
        $nurse = $this->staff($this->org, 'branch_manager'); // staff.view but neither staff.manage nor reports.financial…
        $this->actingAsUser($nurse);
        $row = collect($this->getJson('/api/v1/staff')->json('data'))->firstWhere('id', $this->doctor->id);
        // …branch managers do read the financial reports, so they see it.
        $this->assertSame('40.00', $row['commission_rate']);
    }
}
