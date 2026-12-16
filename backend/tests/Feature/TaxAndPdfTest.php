<?php

namespace Tests\Feature;

use App\Models\Invoice;
use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TaxAndPdfTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected int $patientId;

    protected int $serviceId;

    protected int $productId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        $this->org = $this->makeOrganization('hospital');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'علي', 'last_name' => 'سالم'])->json('data.id');
        $this->serviceId = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 100])->assertCreated()->json('data.id');
        $this->productId = $this->postJson('/api/v1/inventory-items', ['name' => 'فرشاة', 'unit' => 'piece', 'sell_price' => 50, 'is_product' => true])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/inventory-items/{$this->productId}/movements", ['type' => 'purchase', 'quantity' => 20, 'unit_cost' => 10])->assertCreated();
    }

    protected function tax(float $rate, string $scope = 'all', bool $enabled = true): void
    {
        $this->actingAsUser($this->owner)->patchJson('/api/v1/settings', ['tax' => ['enabled' => $enabled, 'rate' => $rate, 'name' => 'ضريبة', 'applies_to' => $scope]])->assertOk();
    }

    protected function invoice(array $extra = [])
    {
        return $this->postJson('/api/v1/invoices', $extra + ['patient_id' => $this->patientId, 'items' => [
            ['service_id' => $this->serviceId, 'quantity' => 1], ['inventory_item_id' => $this->productId, 'quantity' => 1],
        ]])->assertCreated();
    }

    public function test_the_configured_tax_is_computed_by_the_server_after_the_discount(): void
    {
        $this->invoice()->assertJsonPath('data.tax', '0.00')->assertJsonPath('data.total', '150.00'); // off by default

        $this->tax(10);
        // 150 − 30 = 120 → tax 12; the amount typed by the client is ignored.
        $this->invoice(['discount' => 30, 'tax' => 999])->assertJsonPath('data.tax', '12.00')->assertJsonPath('data.total', '132.00')
            ->assertJsonPath('data.tax_rate', '10.00')->assertJsonPath('data.tax_services', '8.00');

        $this->tax(10, 'products');
        $this->invoice()->assertJsonPath('data.tax', '5.00')->assertJsonPath('data.tax_services', '0.00');
        $this->tax(7.5, 'services');
        $old = $this->invoice()->assertJsonPath('data.tax', '7.50')->json('data.id');

        $this->tax(20); // an issued invoice keeps its own rate
        $this->getJson("/api/v1/invoices/{$old}")->assertJsonPath('data.total', '157.50')->assertJsonPath('data.tax_rate', '7.50');

        $today = now()->toDateString();
        $this->getJson("/api/v1/reports/financial?from={$today}&to={$today}")->assertOk()->assertJsonPath('data.summary.tax', '24.50');
    }

    public function test_the_desk_collects_the_tax_and_the_doctor_gets_no_share_of_it(): void
    {
        $this->tax(10);
        $body = ['doctor_id' => $this->doctor->id, 'commission_rate' => 40, 'patient_id' => $this->patientId, 'treated_on' => now($this->org->timezone)->toDateString(), 'method' => 'cash',
            'items' => [['service_id' => $this->serviceId], ['inventory_item_id' => $this->productId]]];
        $this->postJson('/api/v1/reception/checkout', $body + ['paid_services' => 110.01, 'paid_products' => 55])->assertJsonValidationErrors('paid_services');
        $this->postJson('/api/v1/reception/checkout', $body + ['paid_services' => 110, 'paid_products' => 55.01])->assertJsonValidationErrors('paid_products');
        $id = $this->postJson('/api/v1/reception/checkout', $body + ['paid_services' => 110, 'paid_products' => 55])->assertCreated()->json('data.invoice.id');
        $this->assertSame('paid', Invoice::withoutGlobalScopes()->find($id)->status);
        $this->getJson('/api/v1/reports/commissions')->assertOk()->assertJsonPath('data.doctors.0.base', '100.00')->assertJsonPath('data.doctors.0.commission', '40.00');
    }

    public function test_every_document_has_a_pdf_with_the_permission_of_its_page(): void
    {
        $this->tax(10);
        $invoice = $this->invoice()->json('data.id');
        $payment = $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 20, 'method' => 'cash'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => now()->addDay()->setTime(10, 0)->toIso8601String()])->assertCreated();
        $rx = $this->actingAsUser($this->doctor)->postJson("/api/v1/patients/{$this->patientId}/prescriptions", ['notes' => '<script>alert(1)</script>', 'items' => [['drug_name' => 'Paracetamol', 'dose' => 'قرص']]])->assertCreated()->json('data.id');

        $this->assertPdf("/api/v1/prescriptions/{$rx}/pdf");
        $this->get("/api/v1/invoices/{$invoice}/pdf", ['Accept' => 'application/json'])->assertForbidden(); // a doctor does not see invoices

        $this->actingAsUser($this->owner);
        foreach (["invoices/{$invoice}", "payments/{$payment}", "patients/{$this->patientId}/statement"] as $path) {
            $this->assertPdf("/api/v1/{$path}/pdf");
        }
        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->getJson("/api/v1/invoices/{$invoice}/pdf")->assertNotFound();
    }

    protected function assertPdf(string $url): void
    {
        $response = $this->get($url)->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('%PDF-', $response->getContent());
    }
}
