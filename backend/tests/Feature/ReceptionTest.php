<?php

namespace Tests\Feature;

use App\Models\Invoice;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class ReceptionTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected int $patientId;

    protected int $cleaning;

    protected int $filling;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'ملاك', 'last_name' => 'الحداد', 'gender' => 'female'])->json('data.id');
        $this->cleaning = $this->postJson('/api/v1/services', ['name' => 'تنظيف لثة', 'price' => 180, 'duration_minutes' => 30])->assertCreated()->json('data.id');
        $this->filling = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 120, 'duration_minutes' => 30])->assertCreated()->json('data.id');
    }

    protected function product(): int
    {
        $id = $this->postJson('/api/v1/inventory-items', ['name' => 'معجون', 'unit' => 'piece', 'is_product' => true, 'sell_price' => 40])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/inventory-items/{$id}/movements", ['type' => 'purchase', 'quantity' => 10, 'unit_cost' => 25])->assertCreated();

        return $id;
    }

    protected function base(array $extra = []): array
    {
        return [
            'doctor_id' => $this->doctor->id, 'commission_rate' => 50, 'patient_id' => $this->patientId,
            'treated_on' => '2026-12-15', 'method' => 'cash',
            'items' => [['service_id' => $this->cleaning, 'quantity' => 3, 'tooth_number' => 'UR1']],
            ...$extra,
        ];
    }

    public function test_catalog_lists_services_and_branch_products(): void
    {
        $this->product();
        $r = $this->getJson('/api/v1/reception/catalog')->assertOk();
        $r->assertJsonCount(2, 'data.services')->assertJsonCount(1, 'data.products')->assertJsonPath('data.products.0.sell_price', '40.00');
    }

    public function test_checkout_closes_the_visit_in_one_go(): void
    {
        $product = $this->product();
        $company = $this->postJson('/api/v1/insurance-companies', ['name' => 'ليبيا للتأمين', 'default_coverage' => 80])->assertCreated()->json('data.id');
        $policy = $this->postJson("/api/v1/patients/{$this->patientId}/insurances", ['insurance_company_id' => $company, 'member_number' => 'M-1'])->assertCreated()->json('data.id');

        $res = $this->postJson('/api/v1/reception/checkout', $this->base([
            'items' => [
                ['service_id' => $this->cleaning, 'quantity' => 3, 'tooth_number' => 'UR1'], // 540
                ['service_id' => $this->filling], // 120
                ['inventory_item_id' => $product, 'quantity' => 2], // 80, never discounted
            ],
            'services_discount' => 66, // 10 % of the services, spread 54 / 12
            'coverage_percent' => 50,
            'patient_insurance_id' => $policy,
            'paid' => 100,
            'follow_up_at' => '2026-12-20 09:00:00',
            'instructions' => 'مضمضة بالماء والملح',
        ]))->assertCreated()->json('data');

        $inv = $res['invoice'];
        $this->assertSame('674.00', $inv['total']); // 594 + 80
        $this->assertSame('0.00', $inv['discount']);
        $this->assertSame(['54.00', '12.00', '0.00'], array_column($inv['items'], 'discount'));
        $this->assertSame('product', $inv['items'][2]['kind']);
        $this->assertSame('UR1', $inv['items'][0]['tooth_number']);
        $this->assertSame('50.00', $inv['commission_rate']);
        $this->assertSame('مضمضة بالماء والملح', $inv['notes']);
        $this->assertSame('337.00', $res['claim']['claimed_amount']);
        $this->assertSame('100.00', $res['payment']['amount']);
        $this->assertSame($this->doctor->id, $res['follow_up']['doctor_id']);
        $this->getJson("/api/v1/invoices/{$inv['id']}")->assertJsonPath('data.paid_amount', '100.00');
        $this->getJson("/api/v1/inventory-items?filter[is_product]=1")->assertJsonPath("data.0.quantity", "8.00");

        // The doctor earns on what was collected (the report lists them once money came in).
        $this->getJson('/api/v1/reports/commissions?from=2026-12-01&to=2026-12-31')->assertJsonPath('data.doctors.0.doctor_id', $this->doctor->id);
    }

    public function test_nothing_is_saved_when_a_later_step_fails(): void
    {
        // Paying more than is due fails after the invoice was built: everything rolls back.
        $this->postJson('/api/v1/reception/checkout', $this->base(['paid' => 1000]))->assertUnprocessable()->assertJsonValidationErrors('paid');
        $this->assertSame(0, Invoice::count());

        // A follow-up in the past is refused before anything is written.
        $this->postJson('/api/v1/reception/checkout', $this->base(['follow_up_at' => '2026-12-14 09:00:00']))->assertJsonValidationErrors('follow_up_at');
        $this->assertSame(0, Invoice::count());
    }

    public function test_required_fields_and_rules(): void
    {
        $this->postJson('/api/v1/reception/checkout', $this->base(['treated_on' => null]))->assertJsonValidationErrors('treated_on');
        $this->postJson('/api/v1/reception/checkout', $this->base(['treated_on' => '2026-12-16']))->assertJsonValidationErrors('treated_on');
        $this->postJson('/api/v1/reception/checkout', $this->base(['commission_rate' => 33]))->assertJsonValidationErrors('commission_rate');
        $this->postJson('/api/v1/reception/checkout', $this->base(['doctor_id' => null]))->assertJsonValidationErrors('doctor_id');
        $this->postJson('/api/v1/reception/checkout', $this->base(['services_discount' => 541]))->assertJsonValidationErrors('services_discount');
        $this->postJson('/api/v1/reception/checkout', $this->base(['coverage_percent' => 20]))->assertJsonValidationErrors('patient_insurance_id');
        $this->postJson('/api/v1/reception/checkout', $this->base(['items' => [['service_id' => $this->cleaning, 'inventory_item_id' => 1]]]))->assertJsonValidationErrors('items.0');
        $this->assertSame(0, Invoice::count());

        // A past treatment date is fine and becomes the invoice date; cheque is accepted.
        $inv = $this->postJson('/api/v1/reception/checkout', $this->base(['treated_on' => '2026-12-10', 'method' => 'cheque', 'paid' => 540]))->assertCreated()->json('data');
        $this->assertStringStartsWith('2026-12-10', $inv['invoice']['issued_at']);
        $this->assertSame('cheque', $inv['payment']['method']);
        $this->assertSame('paid', $inv['invoice']['status']);
    }

    public function test_receptionist_checks_out_but_cannot_claim_insurance(): void
    {
        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson('/api/v1/reception/catalog')->assertOk();
        $this->postJson('/api/v1/reception/checkout', $this->base(['coverage_percent' => 50, 'patient_insurance_id' => 1]))->assertForbidden();
        $this->postJson('/api/v1/reception/checkout', $this->base(['paid' => 200]))->assertCreated()->assertJsonPath('data.payment.amount', '200.00');

        $this->actingAsUser($this->staff($this->org, 'lab_technician'));
        $this->getJson('/api/v1/reception/catalog')->assertForbidden();
        $this->postJson('/api/v1/reception/checkout', $this->base())->assertForbidden();
    }

    public function test_doctor_notices_list_completed_visits_until_billed(): void
    {
        $appt = $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'service_id' => $this->cleaning, 'starts_at' => '2026-12-15 08:00:00'])->assertCreated()->json('data.id');
        $this->getJson('/api/v1/reception/notices')->assertJsonCount(0, 'data');
        foreach (['arrived', 'in_progress', 'completed'] as $s) {
            $this->postJson("/api/v1/appointments/{$appt}/status", ['status' => $s])->assertOk();
        }
        $this->getJson('/api/v1/reception/notices')->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.type', 'visit')->assertJsonPath('data.0.doctor.id', $this->doctor->id)->assertJsonPath('data.0.service.id', $this->cleaning);

        $this->postJson('/api/v1/reception/checkout', $this->base(['appointment_id' => $appt]))->assertCreated();
        $this->getJson('/api/v1/reception/notices')->assertJsonCount(0, 'data');

        // Another organization sees none of it.
        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->postJson('/api/v1/reception/checkout', $this->base())->assertUnprocessable()->assertJsonValidationErrors(['doctor_id', 'patient_id']);
    }
}
