<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BillingTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected int $patientId;

    protected int $serviceId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
        $this->serviceId = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 150])->json('data.id');
    }

    protected function invoice(float $price, array $extra = [])
    {
        return $this->postJson('/api/v1/invoices', array_merge([
            'patient_id' => $this->patientId,
            'items' => [['description' => 'علاج', 'unit_price' => $price]],
        ], $extra));
    }

    protected function pay(float $amount, array $extra = [])
    {
        return $this->postJson('/api/v1/payments', array_merge(['patient_id' => $this->patientId, 'amount' => $amount, 'method' => 'cash'], $extra));
    }

    public function test_totals_are_computed_on_the_server(): void
    {
        $this->postJson('/api/v1/invoices', [
            'patient_id' => $this->patientId,
            'items' => [
                ['service_id' => $this->serviceId, 'quantity' => 2, 'discount' => 20, 'tooth_number' => '16'],
                ['description' => 'أشعة', 'unit_price' => 33.33, 'quantity' => 3],
            ],
            'discount' => 10,
            'tax' => 5,
            'total' => 1, // ignored
        ])->assertCreated()
            ->assertJsonPath('data.subtotal', '379.99')   // 300 - 20 + 99.99
            ->assertJsonPath('data.total', '374.99')      // - 10 + 5
            ->assertJsonPath('data.status', 'unpaid')
            ->assertJsonPath('data.items.0.total', '280.00')
            ->assertJsonPath('data.number', 'INV-'.now()->year.'-000001');
    }

    public function test_discount_larger_than_invoice_is_rejected(): void
    {
        $this->invoice(100, ['discount' => 150])->assertUnprocessable()->assertJsonValidationErrors('discount');
    }

    public function test_receptionist_cannot_override_catalog_prices(): void
    {
        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => [['service_id' => $this->serviceId, 'unit_price' => 1]]])
            ->assertCreated()->assertJsonPath('data.total', '150.00');
    }

    public function test_partial_payments_then_settlement(): void
    {
        $id = $this->invoice(300)->json('data.id');

        $this->pay(100)->assertCreated()->assertJsonPath('data.number', 'RCT-'.now()->year.'-000001');
        $this->getJson("/api/v1/invoices/{$id}")->assertJsonPath('data.status', 'partial')->assertJsonPath('data.balance', '200.00');

        $this->pay(200);
        $this->getJson("/api/v1/invoices/{$id}")->assertJsonPath('data.status', 'paid')->assertJsonPath('data.paid_amount', '300.00');
    }

    public function test_debt_payment_settles_oldest_invoices_first(): void
    {
        $a = $this->invoice(100)->json('data.id');
        $b = $this->invoice(100)->json('data.id');
        $c = $this->invoice(100)->json('data.id');

        $this->pay(150);

        $this->getJson("/api/v1/invoices/{$a}")->assertJsonPath('data.status', 'paid');
        $this->getJson("/api/v1/invoices/{$b}")->assertJsonPath('data.status', 'partial')->assertJsonPath('data.balance', '50.00');
        $this->getJson("/api/v1/invoices/{$c}")->assertJsonPath('data.status', 'unpaid');
        $this->getJson("/api/v1/patients/{$this->patientId}/account")
            ->assertJsonPath('data.outstanding', '150.00')
            ->assertJsonCount(2, 'data.open_invoices');
    }

    public function test_payment_can_target_a_chosen_invoice(): void
    {
        $a = $this->invoice(100)->json('data.id');
        $b = $this->invoice(100)->json('data.id');

        $this->pay(100, ['invoice_ids' => [$b]])->assertCreated();

        $this->getJson("/api/v1/invoices/{$a}")->assertJsonPath('data.status', 'unpaid');
        $this->getJson("/api/v1/invoices/{$b}")->assertJsonPath('data.status', 'paid');
    }

    public function test_overpayment_becomes_credit_and_is_used_by_next_invoice(): void
    {
        $this->invoice(100);
        $this->pay(250);

        $this->getJson("/api/v1/patients/{$this->patientId}/account")
            ->assertJsonPath('data.available_credit', '150.00')
            ->assertJsonPath('data.balance', '-150.00');

        $this->invoice(120)->assertJsonPath('data.status', 'paid')->assertJsonPath('data.paid_amount', '120.00');
        $this->invoice(100)->assertJsonPath('data.status', 'partial')->assertJsonPath('data.paid_amount', '30.00');

        $this->getJson("/api/v1/patients/{$this->patientId}/account")->assertJsonPath('data.available_credit', '0.00')->assertJsonPath('data.outstanding', '70.00');
    }

    public function test_voiding_a_payment_reopens_its_invoices(): void
    {
        $inv = $this->invoice(200)->json('data.id');
        $p1 = $this->pay(150)->json('data.id');
        $this->pay(50);

        $this->postJson("/api/v1/payments/{$p1}/void", ['reason' => 'خطأ إدخال'])->assertOk()->assertJsonPath('data.status', 'void');
        $this->getJson("/api/v1/invoices/{$inv}")->assertJsonPath('data.status', 'partial')->assertJsonPath('data.paid_amount', '50.00');
        $this->postJson("/api/v1/payments/{$p1}/void", ['reason' => 'again'])->assertUnprocessable();
    }

    public function test_voiding_an_invoice_turns_its_payments_into_credit(): void
    {
        $inv = $this->invoice(200)->json('data.id');
        $this->pay(200);

        $this->postJson("/api/v1/invoices/{$inv}/void", ['reason' => 'فاتورة مكررة'])->assertOk()->assertJsonPath('data.status', 'void');

        $this->getJson("/api/v1/patients/{$this->patientId}/account")
            ->assertJsonPath('data.total_invoiced', '0.00')
            ->assertJsonPath('data.available_credit', '200.00');
        $this->assertDatabaseHas('audit_logs', ['action' => 'invoice.voided']);
    }

    public function test_statement_shows_running_balance(): void
    {
        $this->invoice(300, ['issued_at' => now()->subDays(10)->toDateTimeString()]);
        $this->pay(100, ['paid_at' => now()->subDays(5)->toDateTimeString()]);
        $this->invoice(50, ['issued_at' => now()->subDays(1)->toDateTimeString()]);

        $data = $this->getJson("/api/v1/patients/{$this->patientId}/statement")->assertOk()->json('data');

        $this->assertSame(['300.00', '200.00', '250.00'], array_column($data['entries'], 'balance'));
        $this->assertSame(['invoice', 'payment', 'invoice'], array_column($data['entries'], 'type'));
        $this->assertSame('250.00', $data['closing_balance']);

        // Opening balance carries everything before "from".
        $ranged = $this->getJson("/api/v1/patients/{$this->patientId}/statement?from=".now()->subDays(3)->toDateString())->json('data');
        $this->assertSame('200.00', $ranged['opening_balance']);
        $this->assertCount(1, $ranged['entries']);
    }

    public function test_void_permissions(): void
    {
        $inv = $this->invoice(100)->json('data.id');

        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->postJson("/api/v1/invoices/{$inv}/void", ['reason' => 'x'])->assertForbidden();

        $this->actingAsUser($this->staff($this->org, 'accountant'));
        $this->postJson("/api/v1/invoices/{$inv}/void", ['reason' => 'x'])->assertOk();
    }

    public function test_billing_is_isolated_between_organizations(): void
    {
        $inv = $this->invoice(100)->json('data.id');
        $pay = $this->pay(50)->json('data.id');

        $other = $this->makeOrganization();
        $this->actingAsUser($this->owner($other));

        $this->getJson("/api/v1/invoices/{$inv}")->assertNotFound();
        $this->getJson("/api/v1/payments/{$pay}")->assertNotFound();
        $this->postJson("/api/v1/invoices/{$inv}/void", ['reason' => 'x'])->assertNotFound();
        $this->getJson("/api/v1/patients/{$this->patientId}/account")->assertNotFound();
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 10, 'method' => 'cash'])
            ->assertUnprocessable()->assertJsonValidationErrors('patient_id');
        $this->getJson('/api/v1/invoices')->assertJsonCount(0, 'data');

        // Numbering is per organization.
        $p = $this->postJson('/api/v1/patients', ['first_name' => 'B'])->json('data.id');
        $this->postJson('/api/v1/invoices', ['patient_id' => $p, 'items' => [['description' => 'x', 'unit_price' => 10]]])
            ->assertJsonPath('data.number', 'INV-'.now()->year.'-000001');
    }
}
