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
        return $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'items' => $items, ...$data])->assertCreated();
    }

    protected function pay($amount, array $invoiceIds = [])
    {
        return $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => $amount, 'method' => 'cash', 'invoice_ids' => $invoiceIds ?: null])->assertCreated();
    }

    public function test_commission_is_earned_on_collected_money_with_frozen_rates(): void
    {
        $lab = $this->postJson('/api/v1/services', ['name' => 'تركيبة مختبر', 'price' => 100, 'commission_rate' => 0])->assertCreated()->json('data.id');
        // 200 treatment at the doctor's 40% + 100 lab work at 0%, invoice discount 30 → total 270.
        $inv = $this->invoice([['description' => 'علاج عصب', 'unit_price' => 200], ['service_id' => $lab]], ['discount' => 30])->json('data');
        $this->assertSame('40.00', $inv['items'][0]['commission_rate']);
        $this->assertSame('0.00', $inv['items'][1]['commission_rate']);
        $this->assertSame('علاج عصب', $inv['items'][0]['description']); // lines keep the order they were entered in

        $this->pay(135, [$inv['id']]); // half paid

        // A later rate change must not rewrite this invoice's share.
        $this->patchJson("/api/v1/staff/{$this->doctor->id}", ['commission_rate' => 90])->assertOk();

        $r = $this->getJson('/api/v1/reports/commissions?from=2026-12-01&to=2026-12-31')->assertOk();
        // Half of the 200 line after its share of the discount (200 × 270/300 = 180) → 90 × 40% = 36.
        $r->assertJsonPath('data.doctors.0.doctor_id', $this->doctor->id)
            ->assertJsonPath('data.doctors.0.collected', '135.00')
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
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $this->other->id, 'items' => [['description' => 'y', 'unit_price' => 80]]]);
        $this->pay(130);

        $this->actingAsUser($this->other);
        $r = $this->getJson("/api/v1/reports/commissions?doctor_id={$this->doctor->id}")->assertOk();
        $r->assertJsonCount(1, 'data.doctors')->assertJsonPath('data.doctors.0.doctor_id', $this->other->id)->assertJsonPath('data.doctors.0.commission', '0.00');
        $this->assertCount(1, $r->json('data.lines'));

        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson('/api/v1/reports/commissions')->assertForbidden();

        // Another organization sees nothing of this one.
        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->getJson('/api/v1/reports/commissions')->assertJsonCount(0, 'data.doctors');
        $this->getJson("/api/v1/reports/commissions?doctor_id={$this->doctor->id}")->assertUnprocessable();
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
