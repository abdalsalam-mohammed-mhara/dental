<?php

namespace Tests\Feature;

use App\Models\Organization;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** The insurance part of an invoice is owed by the insurer, not the patient. */
class InsuranceShareTest extends TestCase
{
    use RefreshDatabase;

    protected int $patientId;

    protected int $invoiceId;

    protected int $claimId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');
        $org = $this->makeOrganization();
        $doctor = $this->staff($org, 'doctor');
        $this->actingAsUser($this->owner($org));
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'منى', 'last_name' => 'سعيد'])->json('data.id');
        $service = $this->postJson('/api/v1/services', ['name' => 'خلع', 'price' => 200])->json('data.id');
        $company = $this->postJson('/api/v1/insurance-companies', ['name' => 'المتحدة', 'default_coverage' => 50])->json('data.id');
        $policy = $this->postJson("/api/v1/patients/{$this->patientId}/insurances", ['insurance_company_id' => $company, 'member_number' => 'X-9'])->json('data.id');

        $res = $this->postJson('/api/v1/reception/checkout', [
            'doctor_id' => $doctor->id, 'commission_rate' => 50, 'patient_id' => $this->patientId, 'treated_on' => '2026-12-15',
            'method' => 'cash', 'items' => [['service_id' => $service]],
            'coverage_percent' => 50, 'patient_insurance_id' => $policy, 'paid_services' => 100,
        ])->assertCreated()->json('data');
        $this->invoiceId = $res['invoice']['id'];
        $this->claimId = $res['claim']['id'];
    }

    protected function invoice(): array
    {
        return $this->getJson("/api/v1/invoices/{$this->invoiceId}")->assertOk()->json('data');
    }

    public function test_patient_owes_nothing_once_he_paid_his_part(): void
    {
        $inv = $this->invoice();
        $this->assertSame(['100.00', '100.00', '0.00'], [$inv['balance'], $inv['insurance_due'], $inv['patient_balance']]);
        $this->assertSame('CLM', substr($inv['active_claim']['number'], 0, 3));
        $this->assertSame('المتحدة', $inv['active_claim']['company']['name']);

        $this->getJson("/api/v1/patients/{$this->patientId}/account")
            ->assertJsonPath('data.outstanding', '0.00')->assertJsonPath('data.insurance_due', '100.00')->assertJsonCount(0, 'data.open_invoices');
        $this->getJson("/api/v1/patients/{$this->patientId}/statement")->assertJsonPath('data.closing_balance', '0.00');
        $this->getJson('/api/v1/invoices')->assertJsonPath('data.0.patient_balance', '0.00')->assertJsonPath('data.0.insurance_due', '100.00');

        // Money the patient brings does not pay the insurer's part: it stays as his credit.
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 30, 'method' => 'cash', 'invoice_ids' => [$this->invoiceId]])->assertCreated();
        $this->assertSame('100.00', $this->invoice()['paid_amount']);
    }

    public function test_claim_is_marked_paid_or_not_paid(): void
    {
        $this->getJson('/api/v1/insurance-claims?paid=0')->assertJsonCount(1, 'data')->assertJsonPath('data.0.settled', false)
            ->assertJsonPath('totals.outstanding', '100.00');

        $this->postJson("/api/v1/insurance-claims/{$this->claimId}/settle", ['reference' => 'TR-5'])->assertOk()
            ->assertJsonPath('data.status', 'approved')->assertJsonPath('data.settled', true)->assertJsonPath('data.paid_amount', '100.00');
        $inv = $this->invoice();
        $this->assertSame(['paid', '0.00', '0.00'], [$inv['status'], $inv['insurance_due'], $inv['patient_balance']]);
        $this->getJson('/api/v1/insurance-claims?paid=1')->assertJsonCount(1, 'data')->assertJsonPath('totals.paid', '100.00');
        $this->getJson('/api/v1/insurance-claims?paid=0')->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/insurance-claims/{$this->claimId}/settle")->assertJsonValidationErrors('status');

        // Back to "not paid": the insurer's receipt is voided, the insurer owes it again (not the patient).
        $this->postJson("/api/v1/insurance-claims/{$this->claimId}/unsettle", ['reason' => 'شيك مرتجع'])->assertOk()->assertJsonPath('data.settled', false);
        $inv = $this->invoice();
        $this->assertSame(['partial', '100.00', '0.00'], [$inv['status'], $inv['insurance_due'], $inv['patient_balance']]);
    }

    public function test_what_the_insurer_does_not_cover_goes_back_to_the_patient(): void
    {
        // Approved for 60 only: the other 40 is the patient's.
        $this->postJson("/api/v1/insurance-claims/{$this->claimId}/settle", ['approved_amount' => 60])->assertOk()->assertJsonPath('data.paid_amount', '60.00');
        $inv = $this->invoice();
        $this->assertSame(['40.00', '0.00', '40.00'], [$inv['balance'], $inv['insurance_due'], $inv['patient_balance']]);
        $this->getJson("/api/v1/patients/{$this->patientId}/account")->assertJsonPath('data.outstanding', '40.00')->assertJsonCount(1, 'data.open_invoices');
    }

    public function test_a_cancelled_claim_leaves_the_amount_to_the_patient(): void
    {
        $this->postJson("/api/v1/insurance-claims/{$this->claimId}/cancel", ['reason' => 'البوليصة لا تغطي'])->assertOk();
        $inv = $this->invoice();
        $this->assertSame(['0.00', '100.00'], [$inv['insurance_due'], $inv['patient_balance']]);
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 100, 'method' => 'cash', 'invoice_ids' => [$this->invoiceId]])->assertCreated();
        $this->assertSame('paid', $this->invoice()['status']);
    }

    public function test_a_receptionist_cannot_mark_claims(): void
    {
        $this->actingAsUser($this->staff(Organization::first(), 'receptionist'));
        $this->postJson("/api/v1/insurance-claims/{$this->claimId}/settle")->assertForbidden();
    }
}
