<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class LabTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $tech;

    protected User $doctor;

    protected int $patientId;

    protected array $tests;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization('general_clinic');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->owner = $this->owner($this->org);
        $this->tech = $this->staff($this->org, 'lab_technician');
        $this->doctor = $this->staff($this->org, 'doctor');

        $this->actingAsUser($this->tech);
        $this->tests = [
            $this->postJson('/api/v1/lab-tests', ['name' => 'سكر صائم', 'code' => 'FBS', 'unit' => 'mg/dL', 'reference_range' => '70–100', 'price' => 15])->assertCreated()->json('data.id'),
            $this->postJson('/api/v1/lab-tests', ['name' => 'صورة دم كاملة', 'code' => 'CBC', 'price' => 25])->assertCreated()->json('data.id'),
        ];
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
    }

    protected function order(array $data = [])
    {
        return $this->postJson("/api/v1/patients/{$this->patientId}/lab-orders", ['test_ids' => $this->tests, ...$data]);
    }

    public function test_full_workflow_with_frozen_catalog_and_amendment_history(): void
    {
        $order = $this->order(['doctor_id' => $this->doctor->id, 'priority' => 'urgent'])->assertCreated()->assertJsonPath('data.number', 'LAB-2026-000001')->json('data');

        // Catalog price change does not touch the order.
        $this->actingAsUser($this->tech);
        $this->patchJson("/api/v1/lab-tests/{$this->tests[0]}", ['price' => 99])->assertOk();
        $show = $this->getJson("/api/v1/lab-orders/{$order['id']}")->assertOk()->assertJsonPath('data.items.0.price', '15.00');
        [$fbs, $cbc] = array_column($show->json('data.items'), 'id');

        $this->postJson("/api/v1/lab-orders/{$order['id']}/collect")->assertOk();
        $this->putJson("/api/v1/lab-orders/{$order['id']}/results", ['results' => [['id' => $fbs, 'value' => '130', 'flag' => 'high']]])->assertOk();
        $this->postJson("/api/v1/lab-orders/{$order['id']}/complete")->assertUnprocessable()->assertJsonValidationErrors('results'); // CBC missing
        $this->putJson("/api/v1/lab-orders/{$order['id']}/results", ['results' => [['id' => $cbc, 'value' => 'طبيعي', 'flag' => 'normal']]])->assertOk();
        $this->postJson("/api/v1/lab-orders/{$order['id']}/complete")->assertOk()->assertJsonPath('data.status', 'completed');

        // Released: plain edits are refused, corrections keep the old value.
        $this->putJson("/api/v1/lab-orders/{$order['id']}/results", ['results' => [['id' => $fbs, 'value' => '95']]])->assertUnprocessable();
        $this->postJson("/api/v1/lab-orders/{$order['id']}/items/{$fbs}/amend", ['value' => '95', 'flag' => 'normal'])->assertJsonValidationErrors('reason');
        $res = $this->postJson("/api/v1/lab-orders/{$order['id']}/items/{$fbs}/amend", ['value' => '95', 'flag' => 'normal', 'reason' => 'خطأ إدخال'])->assertOk();
        $res->assertJsonPath('data.items.0.result_value', '95')->assertJsonPath('data.items.0.history.0.result_value', '130')->assertJsonPath('data.items.0.history.0.reason', 'خطأ إدخال');
        $this->postJson("/api/v1/lab-orders/{$order['id']}/cancel", ['reason' => 'x'])->assertUnprocessable();
    }

    public function test_billing_once_with_no_doctor_share(): void
    {
        $this->patchJson("/api/v1/staff/{$this->doctor->id}", ['commission_rate' => 50])->assertOk();
        $id = $this->order(['doctor_id' => $this->doctor->id])->json('data.id');

        $inv = $this->postJson("/api/v1/lab-orders/{$id}/bill")->assertCreated()->assertJsonPath('data.total', '40.00');
        $this->assertSame('0.00', $inv->json('data.items.0.commission_rate'));
        $this->postJson("/api/v1/lab-orders/{$id}/bill")->assertUnprocessable();
        $this->postJson("/api/v1/lab-orders/{$id}/cancel", ['reason' => 'x'])->assertUnprocessable(); // billed

        $this->postJson('/api/v1/invoices/'.$inv->json('data.id').'/void', ['reason' => 'خطأ'])->assertOk();
        $this->postJson("/api/v1/lab-orders/{$id}/bill")->assertCreated(); // rebilling after the void
    }

    public function test_doctor_orders_for_own_patient_and_cannot_see_others(): void
    {
        // Not the doctor's patient yet: refused.
        $this->actingAsUser($this->doctor);
        $this->order()->assertForbidden();

        $this->actingAsUser($this->owner);
        $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-16 10:00', 'ends_at' => '2026-12-16 10:30']);
        $otherPatient = $this->postJson('/api/v1/patients', ['first_name' => 'Sara'])->json('data.id');
        $foreign = $this->postJson("/api/v1/patients/{$otherPatient}/lab-orders", ['test_ids' => [$this->tests[0]]])->json('data.id');

        $this->actingAsUser($this->doctor);
        $mine = $this->order(['doctor_id' => $this->owner->id])->assertCreated()->assertJsonPath('data.doctor_id', $this->doctor->id)->json('data.id');
        $this->getJson('/api/v1/lab-orders')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $mine);
        $this->getJson("/api/v1/lab-orders/{$foreign}")->assertNotFound();
        $this->getJson("/api/v1/lab-orders/{$mine}")->assertJsonPath('data.can.results', true)->assertJsonPath('data.can.manage', false);
        $this->putJson("/api/v1/lab-orders/{$mine}/results", ['results' => []])->assertForbidden();
        $this->postJson("/api/v1/lab-orders/{$mine}/cancel", ['reason' => 'لم يعد مطلوباً'])->assertOk()->assertJsonPath('data.status', 'cancelled');
    }

    public function test_admin_staff_see_orders_without_results_and_isolation(): void
    {
        $id = $this->order()->json('data.id');
        $this->actingAsUser($this->tech);
        $item = $this->getJson("/api/v1/lab-orders/{$id}")->json('data.items.0.id');
        $this->putJson("/api/v1/lab-orders/{$id}/results", ['results' => [['id' => $item, 'value' => '88']]])->assertOk();

        $this->actingAsUser($this->staff($this->org, 'branch_manager')); // lab.view, no medical records
        $this->getJson("/api/v1/lab-orders/{$id}")->assertOk()->assertJsonPath('data.can.results', false)->assertJsonMissingPath('data.items.0.result_value');

        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson('/api/v1/lab-orders')->assertForbidden();

        $this->actingAsUser($this->owner($this->makeOrganization('general_clinic')));
        $this->getJson("/api/v1/lab-orders/{$id}")->assertNotFound();
        $this->getJson('/api/v1/lab-orders')->assertJsonCount(0, 'data');

        $this->actingAsUser($this->owner($this->makeOrganization('dental_clinic', 'basic')));
        $this->getJson('/api/v1/lab-orders')->assertForbidden()->assertJsonPath('code', 'module_disabled');
    }
}
