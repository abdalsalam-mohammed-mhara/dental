<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class DetailReportTest extends TestCase
{
    use RefreshDatabase;

    protected User $doctor;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $org = $this->makeOrganization();
        $this->doctor = $this->staff($org, 'doctor');
        $other = $this->staff($org, 'doctor');
        $this->actingAsUser($this->owner($org));
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'هدى', 'last_name' => 'سالم'])->json('data.id');
        $second = $this->postJson('/api/v1/patients', ['first_name' => 'علي', 'last_name' => 'عمر'])->json('data.id');
        $cleaning = $this->postJson('/api/v1/services', ['name' => 'تنظيف', 'price' => 180])->json('data.id');
        $product = $this->postJson('/api/v1/inventory-items', ['name' => 'معجون', 'unit' => 'piece', 'is_product' => true, 'sell_price' => 40])->json('data.id');
        $this->postJson("/api/v1/inventory-items/{$product}/movements", ['type' => 'purchase', 'quantity' => 10, 'unit_cost' => 25])->assertCreated();

        $visit = fn ($doctor, $patient, $items, $sd, $paid) => $this->postJson('/api/v1/reception/checkout', [
            'doctor_id' => $doctor, 'commission_rate' => 50, 'patient_id' => $patient, 'treated_on' => '2026-12-10', 'method' => 'cash',
            'items' => $items, 'services_discount' => $sd, 'paid_services' => $paid,
        ])->assertCreated();
        $visit($this->doctor->id, $this->patientId, [['service_id' => $cleaning, 'quantity' => 2], ['inventory_item_id' => $product, 'quantity' => 2]], 60, 300);
        $visit($other->id, $second, [['service_id' => $cleaning]], 0, 0);
        $this->postJson('/api/v1/expenses', ['spent_on' => '2026-12-11', 'category' => 'إيجار', 'description' => 'إيجار', 'amount' => 500, 'method' => 'cash'])->assertCreated();
    }

    protected function report(string $type, array $q = [])
    {
        return $this->getJson('/api/v1/reports/details?'.http_build_query(['type' => $type, 'from' => '2026-12-01', 'to' => '2026-12-31', ...$q]))->assertOk();
    }

    public function test_every_report_returns_detailed_rows_and_totals(): void
    {
        $this->report('invoices')->assertJsonCount(2, 'data.rows')->assertJsonPath('data.totals.total', '560.00')->assertJsonPath('data.totals.balance', '260.00');
        $this->report('invoices', ['doctor_id' => $this->doctor->id])->assertJsonCount(1, 'data.rows')
            ->assertJsonPath('data.rows.0.treatments', '300.00')->assertJsonPath('data.rows.0.products', '80.00')->assertJsonPath('data.rows.0.discount', '60.00');
        $this->report('lines', ['kind' => 'product'])->assertJsonCount(1, 'data.rows')->assertJsonPath('data.rows.0.quantity', '2.00');
        $this->report('payments', ['patient_id' => $this->patientId])->assertJsonCount(1, 'data.rows')->assertJsonPath('data.rows.0.applies_to', 'service');
        $this->report('doctors')->assertJsonCount(2, 'data.rows')->assertJsonPath('data.rows.0.share', '150.00')->assertJsonPath('data.rows.0.products', '80.00');
        $this->report('patients')->assertJsonPath('data.rows.0.patient', 'هدى سالم')->assertJsonPath('data.rows.0.balance', '80.00');
        $this->report('services')->assertJsonPath('data.rows.0.quantity', '3.00')->assertJsonPath('data.rows.0.total', '480.00')->assertJsonPath('data.rows.0.discount', '60.00');
        $this->report('products')->assertJsonPath('data.rows.0.cost', '50.00')->assertJsonPath('data.rows.0.profit', '30.00');
        $this->report('expenses')->assertJsonPath('data.totals.amount', '500.00');
    }

    public function test_reports_need_the_financial_permission(): void
    {
        $this->actingAsUser($this->doctor);
        $this->getJson('/api/v1/reports/details?type=invoices')->assertForbidden();
    }
}
