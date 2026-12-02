<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class DentalTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $reception;

    protected User $doctor;

    protected int $patientId;

    protected int $serviceId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-02 08:00:00');

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->reception = $this->staff($this->org, 'receptionist');
        $this->doctor = $this->staff($this->org, 'doctor');

        $this->actingAsUser($this->owner);
        $this->serviceId = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 150])->json('data.id');

        $this->actingAsUser($this->reception);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
        // The doctor's link to the patient: an appointment.
        $this->postJson('/api/v1/appointments', [
            'patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id,
            'starts_at' => '2026-12-03 10:00:00', 'duration_minutes' => 30,
        ])->assertCreated();
    }

    protected function chart(array $data)
    {
        return $this->postJson("/api/v1/patients/{$this->patientId}/dental-chart", $data);
    }

    protected function plan(array $items, array $extra = [])
    {
        return $this->postJson("/api/v1/patients/{$this->patientId}/treatment-plans", ['title' => 'خطة', 'items' => $items, ...$extra]);
    }

    public function test_doctor_charts_findings_with_normalized_surfaces(): void
    {
        $this->actingAsUser($this->doctor);

        $this->chart(['tooth' => '36', 'condition' => 'caries', 'surfaces' => ['o', 'M', 'M']])
            ->assertCreated()->assertJsonPath('data.surfaces', 'MO')->assertJsonPath('data.status', 'active');
        // Whole-tooth conditions ignore surfaces.
        $this->chart(['tooth' => '11', 'condition' => 'crown', 'surfaces' => 'MO'])->assertCreated()->assertJsonPath('data.surfaces', null);
        // Primary teeth (FDI 5x-8x) are valid; 19 and 56 are not teeth.
        $this->chart(['tooth' => '55', 'condition' => 'missing'])->assertCreated();
        $this->chart(['tooth' => '19', 'condition' => 'missing'])->assertUnprocessable()->assertJsonValidationErrors('tooth');
        $this->chart(['tooth' => '56', 'condition' => 'missing'])->assertUnprocessable();
        $this->chart(['tooth' => '36', 'condition' => 'caries', 'surfaces' => 'X'])->assertUnprocessable()->assertJsonValidationErrors('surfaces');

        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertOk()
            ->assertJsonCount(3, 'data.entries')->assertJsonPath('data.can_write', true);
    }

    public function test_findings_are_voided_with_reason_never_deleted(): void
    {
        $this->actingAsUser($this->doctor);
        $id = $this->chart(['tooth' => '21', 'condition' => 'fracture', 'surfaces' => 'B'])->json('data.id');

        $this->postJson("/api/v1/dental-chart/{$id}/void")->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson("/api/v1/dental-chart/{$id}/void", ['reason' => 'سن خطأ'])->assertOk()->assertJsonPath('data.status', 'void');
        $this->postJson("/api/v1/dental-chart/{$id}/void", ['reason' => 'مرة أخرى'])->assertUnprocessable();

        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertJsonPath('data.entries.0.void_reason', 'سن خطأ');
        $this->assertDatabaseHas('audit_logs', ['action' => 'dental_chart.voided', 'description' => 'سن خطأ']);
    }

    public function test_clinical_access_follows_medical_record_permissions(): void
    {
        // Reception: no clinical access at all.
        $this->actingAsUser($this->reception);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertForbidden();
        $this->getJson("/api/v1/patients/{$this->patientId}/treatment-plans")->assertForbidden();

        // Another doctor (view_own) has no appointment with this patient.
        $other = $this->staff($this->org, 'doctor');
        $this->actingAsUser($other);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertForbidden();
        $this->chart(['tooth' => '11', 'condition' => 'caries'])->assertForbidden();

        // The owner (view_all) sees every patient.
        $this->actingAsUser($this->owner);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertOk();
    }

    public function test_other_organizations_cannot_reach_chart_or_plans(): void
    {
        $this->actingAsUser($this->doctor);
        $entry = $this->chart(['tooth' => '11', 'condition' => 'caries'])->json('data.id');
        $plan = $this->plan([['service_id' => $this->serviceId, 'tooth' => '11']])->json('data.id');

        $outsider = $this->owner($this->makeOrganization());
        $this->actingAsUser($outsider);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertNotFound();
        $this->getJson("/api/v1/treatment-plans/{$plan}")->assertNotFound();
        $this->postJson("/api/v1/dental-chart/{$entry}/void", ['reason' => 'x'])->assertNotFound();
    }

    public function test_module_must_be_enabled(): void
    {
        $org = $this->makeOrganization('general_clinic');
        $this->actingAsUser($this->owner($org));
        $patient = $this->postJson('/api/v1/patients', ['first_name' => 'Sara'])->json('data.id');

        $this->getJson("/api/v1/patients/{$patient}/dental-chart")->assertForbidden()->assertJsonPath('code', 'module_disabled');
    }

    public function test_plan_prices_come_from_catalog_and_freeze_on_acceptance(): void
    {
        $this->actingAsUser($this->doctor);
        $res = $this->plan([
            ['service_id' => $this->serviceId, 'tooth' => '36', 'surfaces' => 'OM', 'price' => 10], // doctor cannot change catalog price
            ['description' => 'تنظيف', 'price' => 80, 'discount' => 30],
        ])->assertCreated();

        $res->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.doctor_id', $this->doctor->id)
            ->assertJsonPath('data.items.0.price', '150.00')
            ->assertJsonPath('data.items.0.surfaces', 'MO')
            ->assertJsonPath('data.items.1.total', '50.00')
            ->assertJsonPath('data.totals.total', '200.00');

        $planId = $res->json('data.id');
        $itemId = $res->json('data.items.1.id');
        $this->patchJson("/api/v1/treatment-plan-items/{$itemId}", ['discount' => 90])->assertUnprocessable()->assertJsonValidationErrors('discount');
        $this->patchJson("/api/v1/treatment-plan-items/{$itemId}", ['discount' => 0])->assertOk()->assertJsonPath('data.totals.total', '230.00');
        $this->postJson("/api/v1/patients/{$this->patientId}/treatment-plans", ['title' => 'x', 'items' => [['tooth' => '99', 'description' => 'x', 'price' => 1]]])
            ->assertUnprocessable()->assertJsonValidationErrors('items.0.tooth');

        $this->postJson("/api/v1/treatment-plans/{$planId}/accept")->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->patchJson("/api/v1/treatment-plan-items/{$itemId}", ['discount' => 10])->assertUnprocessable()->assertJsonValidationErrors('plan');
        $this->deleteJson("/api/v1/treatment-plan-items/{$itemId}")->assertUnprocessable();
        $this->postJson("/api/v1/treatment-plans/{$planId}/accept")->assertUnprocessable();
    }

    public function test_empty_plan_cannot_be_accepted_and_draft_cannot_be_worked(): void
    {
        $this->actingAsUser($this->doctor);
        $empty = $this->plan([])->json('data.id');
        $this->postJson("/api/v1/treatment-plans/{$empty}/accept")->assertUnprocessable()->assertJsonValidationErrors('plan');

        $res = $this->plan([['service_id' => $this->serviceId, 'tooth' => '16']]);
        $this->postJson('/api/v1/treatment-plan-items/'.$res->json('data.items.0.id').'/complete')->assertUnprocessable()->assertJsonValidationErrors('plan');
    }

    public function test_completing_procedures_updates_chart_and_plan_status(): void
    {
        $this->actingAsUser($this->doctor);
        $finding = $this->chart(['tooth' => '36', 'condition' => 'caries', 'surfaces' => 'MO'])->json('data.id');
        $res = $this->plan([
            ['service_id' => $this->serviceId, 'chart_entry_id' => $finding],
            ['description' => 'تلميع', 'price' => 40],
        ]);
        $res->assertJsonPath('data.items.0.tooth', '36')->assertJsonPath('data.items.0.surfaces', 'MO'); // taken from the finding
        [$fill, $polish] = [$res->json('data.items.0.id'), $res->json('data.items.1.id')];
        $planId = $res->json('data.id');
        $this->postJson("/api/v1/treatment-plans/{$planId}/accept")->assertOk();

        $this->postJson("/api/v1/treatment-plan-items/{$fill}/complete", ['result_condition' => 'filling'])->assertOk()
            ->assertJsonPath('data.status', 'in_progress')
            ->assertJsonPath('data.items.0.status', 'completed')
            ->assertJsonPath('data.items.0.completed_by', $this->doctor->id)
            ->assertJsonPath('data.totals.completed', '150.00');
        $this->postJson("/api/v1/treatment-plan-items/{$fill}/complete")->assertUnprocessable();

        $entries = collect($this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->json('data.entries'));
        $this->assertSame('resolved', $entries->firstWhere('id', $finding)['status']);
        $this->assertNotNull($entries->first(fn ($e) => $e['condition'] === 'filling' && $e['tooth'] === '36' && $e['surfaces'] === 'MO' && $e['status'] === 'active'));

        $this->postJson("/api/v1/treatment-plan-items/{$polish}/cancel", ['reason' => 'غير لازم'])->assertOk()
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.totals.total', '150.00');
    }

    public function test_cancelling_a_plan_keeps_completed_work(): void
    {
        $this->actingAsUser($this->doctor);
        $res = $this->plan([['service_id' => $this->serviceId, 'tooth' => '11'], ['service_id' => $this->serviceId, 'tooth' => '12']]);
        $planId = $res->json('data.id');
        $this->postJson("/api/v1/treatment-plans/{$planId}/accept");
        $this->postJson('/api/v1/treatment-plan-items/'.$res->json('data.items.0.id').'/complete')->assertOk();

        $this->postJson("/api/v1/treatment-plans/{$planId}/cancel")->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson("/api/v1/treatment-plans/{$planId}/cancel", ['reason' => 'سافر المريض'])->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.items.0.status', 'completed')
            ->assertJsonPath('data.items.1.status', 'cancelled');
        $this->postJson("/api/v1/treatment-plans/{$planId}/items", ['description' => 'x', 'price' => 5])->assertUnprocessable();
    }

    public function test_reception_bills_completed_procedures_once_at_the_agreed_price(): void
    {
        $this->actingAsUser($this->owner); // owner may set a custom price
        $res = $this->plan([['service_id' => $this->serviceId, 'tooth' => '46', 'price' => 120, 'discount' => 20], ['service_id' => $this->serviceId, 'tooth' => '47']]);
        $planId = $res->json('data.id');
        [$done, $pending] = [$res->json('data.items.0.id'), $res->json('data.items.1.id')];
        $this->postJson("/api/v1/treatment-plans/{$planId}/accept");
        $this->postJson("/api/v1/treatment-plan-items/{$done}/complete")->assertOk();

        $this->actingAsUser($this->reception);
        $this->getJson("/api/v1/patients/{$this->patientId}/unbilled-procedures")->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $done)->assertJsonPath('data.0.total', '100.00')
            ->assertJsonMissingPath('data.0.notes');

        // Not completed yet → cannot be billed.
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => [['treatment_plan_item_id' => $pending]]])
            ->assertUnprocessable()->assertJsonValidationErrors('items.0.treatment_plan_item_id');

        $invoice = $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => [['treatment_plan_item_id' => $done, 'unit_price' => 1]]])
            ->assertCreated()
            ->assertJsonPath('data.total', '100.00')
            ->assertJsonPath('data.items.0.tooth_number', '46')
            ->assertJsonPath('data.items.0.discount', '20.00');
        $this->getJson("/api/v1/patients/{$this->patientId}/unbilled-procedures")->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => [['treatment_plan_item_id' => $done]]])
            ->assertUnprocessable()->assertJsonValidationErrors('items.0.treatment_plan_item_id');

        // Another patient cannot be billed for it.
        $other = $this->postJson('/api/v1/patients', ['first_name' => 'Other'])->json('data.id');
        $this->postJson('/api/v1/invoices', ['patient_id' => $other, 'items' => [['treatment_plan_item_id' => $done]]])->assertUnprocessable();

        // Voiding the invoice releases the procedure for billing again.
        $this->actingAsUser($this->owner);
        $this->getJson("/api/v1/treatment-plans/{$planId}")->assertJsonPath('data.items.0.billed', true)->assertJsonPath('data.totals.billed', '100.00');
        $this->postJson('/api/v1/invoices/'.$invoice->json('data.id').'/void', ['reason' => 'خطأ'])->assertOk();
        $this->getJson("/api/v1/patients/{$this->patientId}/unbilled-procedures")->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/treatment-plans/{$planId}")->assertJsonPath('data.items.0.billed', false);
    }
}
