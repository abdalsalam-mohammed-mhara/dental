<?php

namespace Tests\Feature;

use App\Models\Expense;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class CommissionPayoutTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected int $patientId;

    protected int $cleaning;

    protected int $filling;

    protected int $product;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'سالم', 'last_name' => 'علي'])->json('data.id');
        $this->cleaning = $this->postJson('/api/v1/services', ['name' => 'تنظيف', 'price' => 180])->json('data.id');
        $this->filling = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 120])->json('data.id');
        $this->product = $this->postJson('/api/v1/inventory-items', ['name' => 'معجون', 'unit' => 'piece', 'is_product' => true, 'sell_price' => 40])->json('data.id');
        $this->postJson("/api/v1/inventory-items/{$this->product}/movements", ['type' => 'purchase', 'quantity' => 10, 'unit_cost' => 25])->assertCreated();
    }

    protected function visit(string $day, int $rate, array $items, float $paidServices, float $paidProducts = 0): int
    {
        return $this->postJson('/api/v1/reception/checkout', [
            'doctor_id' => $this->doctor->id, 'commission_rate' => $rate, 'patient_id' => $this->patientId,
            'treated_on' => $day, 'method' => 'cash', 'items' => $items,
            'paid_services' => $paidServices, 'paid_products' => $paidProducts,
        ])->assertCreated()->json('data.invoice.id');
    }

    protected function file(): array
    {
        return $this->getJson("/api/v1/commissions/doctors/{$this->doctor->id}?year=2026")->assertOk()->json('data');
    }

    protected function pay(array $extra = [])
    {
        return $this->postJson("/api/v1/commissions/doctors/{$this->doctor->id}/payouts", ['month' => '2026-12', 'paid_on' => '2026-12-15', 'method' => 'cash', ...$extra]);
    }

    public function test_doctor_file_is_split_by_month_and_materials_never_count(): void
    {
        $a = $this->visit('2026-12-02', 50, [['service_id' => $this->cleaning], ['inventory_item_id' => $this->product]], 180, 40);
        $this->visit('2026-12-05', 40, [['service_id' => $this->filling]], 60); // half paid
        $this->visit('2026-11-20', 50, [['service_id' => $this->filling]], 120);

        $f = $this->file();
        $this->assertSame(['2026-12', '2026-11'], array_column($f['months'], 'month'));
        $dec = $f['months'][0];
        $this->assertSame(2, $dec['invoice_count']);
        $this->assertSame('40.00', $dec['products_total']); // shown apart, no share
        $this->assertSame('300.00', $dec['treatments_total']);
        $this->assertSame('138.00', $dec['share']); // 180×50% + 120×40%
        $this->assertSame('162.00', $dec['clinic_share']);
        $this->assertSame('114.00', $dec['earned']); // 90 + 60×40%
        $this->assertSame('114.00', $dec['payable']);
        $this->assertSame('24.00', $dec['waiting']); // due when the patient pays the rest
        $row = collect($dec['invoices'])->firstWhere('invoice_id', $a);
        $this->assertSame(['50.00', '220.00', '40.00', '90.00'], [$row['rate'], $row['invoice_total'], $row['products_total'], $row['share']]);
        $this->assertSame('60.00', $f['months'][1]['payable']);
    }

    public function test_paying_by_invoice_then_the_rest_of_the_month_goes_to_expenses(): void
    {
        $a = $this->visit('2026-12-02', 50, [['service_id' => $this->cleaning]], 180);
        $this->visit('2026-12-05', 40, [['service_id' => $this->filling]], 120);

        $this->pay(['invoice_ids' => [$a]])->assertCreated()->assertJsonPath('data.amount', '90.00')->assertJsonPath('data.invoice_count', 1);
        $this->assertSame('48.00', $this->file()['months'][0]['payable']);
        $this->pay()->assertCreated()->assertJsonPath('data.amount', '48.00');
        $this->pay()->assertJsonValidationErrors('invoice_ids'); // nothing left

        // An invoice added to the same month later is paid in that month.
        $this->visit('2026-12-14', 50, [['service_id' => $this->cleaning]], 180);
        $this->assertSame('90.00', $this->file()['months'][0]['payable']);
        $this->pay()->assertCreated()->assertJsonPath('data.amount', '90.00');

        $expenses = Expense::where('category', 'عمولات الأطباء')->orderBy('id')->get();
        $this->assertSame(['90.00', '48.00', '90.00'], $expenses->pluck('amount')->all());
        $f = $this->file();
        $this->assertSame('228.00', $f['months'][0]['paid']);
        $this->assertCount(3, $f['payouts']);

        // Voiding the expense cancels that payout: the invoice is due again.
        $this->postJson("/api/v1/expenses/{$expenses[0]->id}/void", ['reason' => 'خطأ'])->assertOk();
        $this->assertSame('90.00', $this->file()['months'][0]['payable']);
    }

    public function test_doctor_sees_only_his_file_and_cannot_pay(): void
    {
        $this->visit('2026-12-02', 50, [['service_id' => $this->cleaning]], 180);
        $other = $this->staff($this->org, 'doctor');

        $this->actingAsUser($this->doctor);
        $this->getJson("/api/v1/commissions/doctors/{$this->doctor->id}")->assertOk()->assertJsonPath('data.totals.payable', '90.00');
        $this->getJson("/api/v1/commissions/doctors/{$other->id}")->assertForbidden();
        $this->pay()->assertForbidden();

        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->getJson("/api/v1/commissions/doctors/{$this->doctor->id}")->assertNotFound();
    }
}
