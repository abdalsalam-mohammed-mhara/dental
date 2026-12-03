<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PharmacyTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $pharmacist;

    protected User $doctor;

    protected int $patientId;

    protected int $drugId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization('hospital');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->owner = $this->owner($this->org);
        $this->pharmacist = $this->staff($this->org, 'inventory_manager'); // holds pharmacy.manage
        $this->doctor = $this->staff($this->org, 'doctor');

        $this->actingAsUser($this->pharmacist);
        $this->drugId = $this->postJson('/api/v1/inventory-items', ['name' => 'Amoxicillin 500mg', 'unit' => 'box', 'is_medication' => true, 'sell_price' => 12])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/inventory-items/{$this->drugId}/movements", ['type' => 'purchase', 'quantity' => 5, 'unit_cost' => 6])->assertCreated();

        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
        $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-16 10:00', 'ends_at' => '2026-12-16 10:30'])->assertCreated();
    }

    protected function prescribe()
    {
        $this->actingAsUser($this->doctor);

        return $this->postJson("/api/v1/patients/{$this->patientId}/prescriptions", ['items' => [
            ['inventory_item_id' => $this->drugId, 'dose' => '1 cap', 'frequency' => '3x/day', 'duration' => '7 days', 'quantity' => 3],
            ['drug_name' => 'Paracetamol syrup', 'quantity' => 1], // not stocked: bought outside
        ]]);
    }

    public function test_doctor_prescribes_and_pharmacist_dispenses_and_bills(): void
    {
        $rx = $this->prescribe()->assertCreated()->assertJsonPath('data.number', 'RX-2026-000001')
            ->assertJsonPath('data.doctor_id', $this->doctor->id)->assertJsonPath('data.items.0.drug_name', 'Amoxicillin 500mg')->json('data');
        [$amox, $para] = array_column($rx['items'], 'id');

        $this->actingAsUser($this->pharmacist);
        $this->postJson("/api/v1/prescriptions/{$rx['id']}/dispense", ['lines' => [['id' => $para, 'quantity' => 1]]])->assertJsonValidationErrors('lines.0.id'); // not stocked
        $this->postJson("/api/v1/prescriptions/{$rx['id']}/dispense", ['lines' => [['id' => $amox, 'quantity' => 4]]])->assertJsonValidationErrors('lines.0.quantity'); // only 3 prescribed

        // Pharmacist without invoices.create cannot bill.
        $this->postJson("/api/v1/prescriptions/{$rx['id']}/dispense", ['lines' => [['id' => $amox, 'quantity' => 1]], 'bill' => true])->assertForbidden();
        $this->postJson("/api/v1/prescriptions/{$rx['id']}/dispense", ['lines' => [['id' => $amox, 'quantity' => 1]]])->assertOk()->assertJsonPath('data.status', 'partial');
        $this->getJson('/api/v1/inventory-items?search=Amox')->assertJsonPath('data.0.quantity', '4.00');

        $this->actingAsUser($this->owner);
        $res = $this->postJson("/api/v1/prescriptions/{$rx['id']}/dispense", ['lines' => [['id' => $amox, 'quantity' => 2]], 'bill' => true])->assertOk();
        $res->assertJsonPath('data.status', 'dispensed')->assertJsonPath('invoice.total', '24.00');
        $this->assertCount(2, $res->json('data.dispenses'));
        $this->getJson('/api/v1/stock-movements?filter[type]=dispense')->assertJsonCount(2, 'data')->assertJsonPath('data.0.balance_after', '2.00');
        $this->postJson("/api/v1/prescriptions/{$rx['id']}/cancel", ['reason' => 'x'])->assertUnprocessable();
        $this->postJson("/api/v1/prescriptions/{$rx['id']}/dispense", ['lines' => [['id' => $amox, 'quantity' => 1]]])->assertUnprocessable();
    }

    public function test_stock_never_goes_below_zero(): void
    {
        $this->actingAsUser($this->doctor);
        $id = $this->postJson("/api/v1/patients/{$this->patientId}/prescriptions", ['items' => [['inventory_item_id' => $this->drugId, 'quantity' => 8]]])->json('data.id');
        $item = $this->getJson("/api/v1/prescriptions/{$id}")->json('data.items.0.id');

        $this->actingAsUser($this->pharmacist);
        $this->postJson("/api/v1/prescriptions/{$id}/dispense", ['lines' => [['id' => $item, 'quantity' => 6]]])->assertJsonValidationErrors('quantity');
        $this->getJson("/api/v1/prescriptions/{$id}")->assertJsonPath('data.status', 'active')->assertJsonPath('data.items.0.dispensed_quantity', '0.00');
    }

    public function test_access_rules(): void
    {
        // A doctor cannot prescribe for a patient who is not theirs.
        $this->actingAsUser($this->owner);
        $other = $this->postJson('/api/v1/patients', ['first_name' => 'Sara'])->json('data.id');
        $this->actingAsUser($this->doctor);
        $this->postJson("/api/v1/patients/{$other}/prescriptions", ['items' => [['drug_name' => 'X']]])->assertForbidden();

        $id = $this->prescribe()->json('data.id');
        $this->getJson('/api/v1/prescriptions')->assertJsonCount(1, 'data');
        $this->postJson("/api/v1/prescriptions/{$id}/dispense", ['lines' => [['id' => 1, 'quantity' => 1]]])->assertForbidden();
        $this->getJson('/api/v1/medicines')->assertOk()->assertJsonMissingPath('data.0.average_cost');

        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson("/api/v1/prescriptions/{$id}")->assertForbidden();
        $this->getJson("/api/v1/patients/{$this->patientId}/prescriptions")->assertForbidden();

        $doctor2 = $this->staff($this->org, 'doctor');
        $this->actingAsUser($doctor2);
        $this->getJson("/api/v1/prescriptions/{$id}")->assertNotFound();
        $this->getJson('/api/v1/prescriptions')->assertJsonCount(0, 'data');

        $this->actingAsUser($this->doctor);
        $this->postJson("/api/v1/prescriptions/{$id}/cancel", ['reason' => 'تغيير العلاج'])->assertOk()->assertJsonPath('data.status', 'cancelled');

        $this->actingAsUser($this->owner($this->makeOrganization('hospital')));
        $this->getJson("/api/v1/prescriptions/{$id}")->assertNotFound();

        $this->actingAsUser($this->owner($this->makeOrganization('dental_clinic')));
        $this->getJson('/api/v1/prescriptions')->assertForbidden()->assertJsonPath('code', 'module_disabled');
    }
}
