<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class InsuranceTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $accountant;

    protected int $patientId;

    protected int $companyId;

    protected int $policyId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization('general_clinic');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->owner = $this->owner($this->org);
        $this->accountant = $this->staff($this->org, 'accountant');

        $this->actingAsUser($this->accountant);
        $this->companyId = $this->postJson('/api/v1/insurance-companies', ['name' => 'ليبيا للتأمين', 'code' => 'LIC', 'default_coverage' => 80])->assertCreated()->json('data.id');

        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
        $this->policyId = $this->postJson("/api/v1/patients/{$this->patientId}/insurances", [
            'insurance_company_id' => $this->companyId, 'member_number' => 'M-100', 'valid_from' => '2026-01-01', 'valid_to' => '2026-12-31',
        ])->assertCreated()->json('data.id');
        $this->actingAsUser($this->accountant);
    }

    protected function invoice(float $price = 200): array
    {
        return $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'items' => [['description' => 'كشف', 'unit_price' => $price]]])->assertCreated()->json('data');
    }

    protected function claim(int $invoiceId, array $data = [])
    {
        return $this->postJson('/api/v1/insurance-claims', ['invoice_id' => $invoiceId, 'patient_insurance_id' => $this->policyId, ...$data]);
    }

    public function test_claim_lifecycle_with_partial_approval_and_insurer_receipt(): void
    {
        $inv = $this->invoice(200);
        $this->getJson("/api/v1/patients/{$this->patientId}/insurances")->assertJsonPath('data.0.effective_coverage', '80.00')->assertJsonPath('data.0.valid_today', true);

        // Default claim = coverage of the invoice total.
        $claim = $this->claim($inv['id'])->assertCreated()->assertJsonPath('data.number', 'CLM-2026-000001')->assertJsonPath('data.claimed_amount', '160.00')->json('data');
        $this->claim($inv['id'])->assertJsonValidationErrors('invoice_id'); // one active claim per invoice
        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/respond", ['approved_amount' => 100])->assertUnprocessable(); // not submitted

        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/submit", ['insurer_reference' => 'REF-9'])->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/respond", ['approved_amount' => 170])->assertJsonValidationErrors('approved_amount'); // above claimed
        $res = $this->postJson("/api/v1/insurance-claims/{$claim['id']}/respond", ['approved_amount' => 150])->assertOk();
        $res->assertJsonPath('data.status', 'approved')->assertJsonPath('data.outstanding', '150.00')->assertJsonPath('data.patient_share', '50.00');

        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/payments", ['amount' => 151])->assertJsonValidationErrors('amount');
        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/payments", ['amount' => 100])->assertCreated()->assertJsonPath('data.paid_amount', '100.00')->assertJsonPath('data.outstanding', '50.00');
        $this->getJson("/api/v1/invoices/{$inv['id']}")->assertJsonPath('data.paid_amount', '100.00')->assertJsonPath('data.status', 'partial');
        $this->getJson('/api/v1/payments?filter[method]=insurance')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/insurance-companies')->assertJsonPath('data.0.receivable', '50.00');

        // Integrity: cannot cancel a claim with insurer money, nor void its invoice while the claim is active.
        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/cancel", ['reason' => 'x'])->assertUnprocessable();
        $this->postJson("/api/v1/invoices/{$inv['id']}/void", ['reason' => 'x'])->assertUnprocessable();

        // Voiding the insurer receipt puts the amount back to outstanding.
        $paymentId = $this->getJson("/api/v1/insurance-claims/{$claim['id']}")->json('data.payments.0.id');
        $this->postJson("/api/v1/payments/{$paymentId}/void", ['reason' => 'شيك مرتجع'])->assertOk();
        $this->getJson("/api/v1/insurance-claims/{$claim['id']}")->assertJsonPath('data.outstanding', '150.00');
        $this->postJson("/api/v1/insurance-claims/{$claim['id']}/cancel", ['reason' => 'خطأ'])->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson("/api/v1/invoices/{$inv['id']}/void", ['reason' => 'x'])->assertOk();
    }

    public function test_claim_amount_is_capped_by_balance_validity_and_annual_limit(): void
    {
        $inv = $this->invoice(200);
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 150, 'method' => 'cash', 'invoice_ids' => [$inv['id']]])->assertCreated();
        $this->claim($inv['id'])->assertCreated()->assertJsonPath('data.claimed_amount', '50.00'); // only the balance

        $inv2 = $this->invoice(100);
        $this->patchJson("/api/v1/patient-insurances/{$this->policyId}", ['annual_limit' => 120])->assertOk();
        $this->claim($inv2['id'], ['claimed_amount' => 80])->assertJsonValidationErrors('claimed_amount'); // 50 used, 70 left
        $this->claim($inv2['id'], ['claimed_amount' => 70])->assertCreated();

        $this->patchJson("/api/v1/patient-insurances/{$this->policyId}", ['valid_to' => '2026-12-01'])->assertOk();
        $inv3 = $this->invoice(10);
        $this->claim($inv3['id'])->assertJsonValidationErrors('patient_insurance_id'); // expired
    }

    public function test_rejection_leaves_the_full_balance_on_the_patient(): void
    {
        $inv = $this->invoice(120);
        $id = $this->claim($inv['id'])->json('data.id');
        $this->postJson("/api/v1/insurance-claims/{$id}/submit")->assertOk();
        $this->postJson("/api/v1/insurance-claims/{$id}/respond", ['approved_amount' => 0, 'response_notes' => 'غير مغطى'])->assertOk()
            ->assertJsonPath('data.status', 'rejected')->assertJsonPath('data.patient_share', '120.00');
        $this->postJson("/api/v1/insurance-claims/{$id}/payments", ['amount' => 10])->assertUnprocessable();
        $this->claim($inv['id'])->assertCreated(); // a rejected claim no longer holds the invoice
    }

    public function test_permissions_and_isolation(): void
    {
        $inv = $this->invoice(50);
        $claim = $this->claim($inv['id'])->json('data.id');

        $reception = $this->staff($this->org, 'receptionist');
        $this->actingAsUser($reception);
        $this->getJson("/api/v1/patients/{$this->patientId}/insurances")->assertOk()->assertJsonCount(1, 'data'); // front desk sees the card
        $this->postJson("/api/v1/patients/{$this->patientId}/insurances", ['insurance_company_id' => $this->companyId, 'member_number' => 'X'])->assertCreated();
        $this->getJson('/api/v1/insurance-claims')->assertForbidden();
        $this->getJson('/api/v1/insurance-companies')->assertOk()->assertJsonMissingPath('data.0.receivable');

        $this->actingAsUser($this->staff($this->org, 'doctor'));
        $this->postJson("/api/v1/patients/{$this->patientId}/insurances", ['insurance_company_id' => $this->companyId, 'member_number' => 'Y'])->assertForbidden();

        $other = $this->makeOrganization('general_clinic');
        $this->actingAsUser($this->owner($other));
        $this->getJson("/api/v1/insurance-claims/{$claim}")->assertNotFound();
        $this->getJson('/api/v1/insurance-companies')->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/patients/{$this->patientId}/insurances", ['insurance_company_id' => $this->companyId, 'member_number' => 'Z'])->assertNotFound();
        $this->getJson('/api/v1/insurance-claims')->assertOk()->assertJsonCount(0, 'data');

        $this->actingAsUser($this->owner($this->makeOrganization('beauty_center')));
        $this->getJson('/api/v1/insurance-claims')->assertForbidden()->assertJsonPath('code', 'module_disabled');
    }
}
