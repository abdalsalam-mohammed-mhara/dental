<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Expense;
use App\Models\InventoryItem;
use App\Models\Invoice;
use App\Models\Organization;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\Service;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use App\Support\Tenancy\TenantContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class FirebaseImportTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $doctor;

    protected string $file;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00');
        $this->org = $this->makeOrganization('dental_clinic');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->doctor = $this->staff($this->org, 'doctor'); // named "Doctor"
        $this->file = tempnam(sys_get_temp_dir(), 'fb').'.json';
        file_put_contents($this->file, json_encode($this->export()));
    }

    protected function tearDown(): void
    {
        @unlink($this->file);
        parent::tearDown();
    }

    protected function export(): array
    {
        return ['format' => 'firebase-dental-v1', 'branches' => [[
            'id' => 'branch_main', 'name' => 'الفرع الرئيسي',
            'collections' => [
                'products' => [
                    ['id' => 'p1', 'name' => 'حشوة', 'type' => 'service', 'price' => 100, 'duration' => 45, 'category' => 'ترميم'],
                    ['id' => 'p2', 'name' => 'قفازات', 'type' => 'material', 'quantity' => 40, 'cost' => 2.5, 'reorderLevel' => 10],
                ],
                'patients' => [
                    ['id' => 'c1', 'name' => 'سالم  أحمد علي', 'phone' => '0911', 'gender' => 'ذكر', 'allergies' => 'بنسلين', 'age' => '34', 'createdAt' => ['_seconds' => 1735725600]],
                    ['id' => 's1', 'name' => 'مورد', 'type' => 'supplier'],
                ],
                'invoices' => [
                    // Debt payment listed first: it must still be applied after its invoice exists.
                    ['id' => 'i3', 'isDebtPayment' => true, 'originalInvoiceId' => 'i1', 'invoiceNumber' => 'DP-1', 'date' => '2025-03-01T09:00:00Z', 'paidAmount' => 50, 'total' => 50, 'paymentMethod' => 'cash', 'patientName' => 'سالم أحمد علي'],
                    ['id' => 'i1', 'invoiceNumber' => '483920', 'date' => '2025-02-10T09:00:00Z', 'patientName' => 'سالم أحمد علي', 'doctorName' => 'doctor',
                        'items' => [['name' => 'حشوة', 'type' => 'service', 'quantity' => 2, 'price' => 100, 'toothNumber' => '16'], ['name' => 'قفازات', 'type' => 'material', 'quantity' => 1, 'price' => 10]],
                        'discount' => 10, 'total' => 200, 'paidAmount' => 120, 'paymentMethod' => 'card', 'doctorCasePercentage' => 30],
                    ['id' => 'i2', 'invoiceNumber' => '555', 'date' => '2025-02-11T09:00:00Z', 'patientName' => 'مريض جديد', 'patientInfo' => ['phone' => '0922'], 'doctorName' => 'د. غير موجود',
                        'items' => [['name' => 'تنظيف', 'quantity' => 1, 'price' => 80]], 'total' => 80, 'paidAmount' => 0],
                    ['id' => 'i4', 'invoiceNumber' => '556', 'date' => '2025-02-12T09:00:00Z', 'patientName' => 'سالم أحمد علي', 'returnStatus' => 'returned',
                        'items' => [['name' => 'حشوة', 'quantity' => 1, 'price' => 100]], 'total' => 100, 'paidAmount' => 100],
                    ['id' => 'i5', 'invoiceType' => 'return', 'invoiceNumber' => 'R-556', 'date' => '2025-02-13T09:00:00Z'],
                    ['id' => 'a1', 'invoiceType' => 'appointment', 'invoiceNumber' => 'APP-1', 'date' => '2025-02-10T09:00:00Z', 'appointmentDate' => '2027-01-05', 'appointmentTime' => '10:30', 'patientName' => 'سالم أحمد علي', 'doctorName' => 'Doctor', 'status' => 'scheduled'],
                    ['id' => 'a2', 'invoiceType' => 'appointment', 'invoiceNumber' => 'APP-2', 'date' => '2025-02-10T09:00:00Z', 'appointmentDate' => '2027-01-06', 'patientName' => 'سالم أحمد علي', 'doctorName' => 'مجهول'],
                ],
                'expenses' => [
                    ['id' => 'e1', 'description' => 'كهرباء', 'category' => 'مرافق', 'amount' => 75.5, 'date' => '2025-02-01', 'paymentMethod' => 'cash'],
                    ['id' => 'e2', 'description' => 'صفر', 'amount' => 0, 'date' => '2025-02-01'],
                ],
            ],
        ]]];
    }

    protected function inOrg(callable $fn): mixed
    {
        return app(TenantContext::class)->forOrganization($this->org, $fn);
    }

    public function test_full_import_maps_every_entity_with_original_dates(): void
    {
        $this->artisan('legacy:import-firebase', ['organization' => $this->org->slug, 'file' => $this->file])->assertSuccessful();

        $this->inOrg(function () {
            $this->assertSame(['حشوة'], Service::pluck('name')->all());
            $gloves = InventoryItem::where('name', 'قفازات')->first();
            $this->assertSame('40.00', $gloves->quantity);
            $this->assertSame('2.50', $gloves->average_cost);

            $salem = Patient::where('first_name', 'سالم')->first();
            $this->assertSame('أحمد علي', $salem->last_name);
            $this->assertSame('male', $salem->gender);
            $this->assertStringContainsString('الحساسية: بنسلين', $salem->notes);
            $this->assertSame('2025-01-01', $salem->created_at->toDateString());
            $this->assertSame(2, Patient::count()); // supplier skipped, "مريض جديد" created from the invoice

            // Items 2×100 + 10 = 210, old total 200 → discount 10; paid 120 at sale + 50 debt payment.
            $inv = Invoice::where('notes', 'like', '%483920%')->with('items')->first();
            $this->assertSame('INV-2025-000001', $inv->number);
            $this->assertSame('2025-02-10', $inv->issued_at->toDateString());
            $this->assertSame(['200.00', '170.00', 'partial'], [$inv->total, $inv->paid_amount, $inv->status]);
            $this->assertSame($this->doctor->id, $inv->doctor_id);
            $this->assertSame(['30.00', '0.00'], $inv->items->pluck('commission_rate')->all());
            $this->assertSame('16', $inv->items[0]->tooth_number);
            $this->assertNotNull($inv->items[0]->service_id);

            $this->assertSame(['card', 'cash'], Payment::orderBy('id')->pluck('method')->all());
            $this->assertSame('RCT-2025-000001', Payment::orderBy('id')->value('number'));

            $unknown = Invoice::where('notes', 'like', '%555%')->first();
            $this->assertNull($unknown->doctor_id);
            $this->assertStringContainsString('د. غير موجود', $unknown->notes);

            $this->assertSame('void', Invoice::where('notes', 'like', '%556%')->value('status'));

            $this->assertSame(1, Appointment::count());
            $this->assertSame('2027-01-05 10:30', Appointment::first()->starts_at->format('Y-m-d H:i'));

            $exp = Expense::first();
            $this->assertSame(['EXP-2025-000001', '75.50', 'مرافق'], [$exp->number, $exp->amount, $exp->category]);
            $this->assertSame(1, Expense::count());
        });
    }

    public function test_rerun_is_idempotent_and_dry_run_saves_nothing(): void
    {
        $this->artisan('legacy:import-firebase', ['organization' => $this->org->id, 'file' => $this->file, '--dry-run' => true])->assertSuccessful();
        $this->inOrg(fn () => $this->assertSame(0, Patient::count() + Invoice::count() + Service::count()));
        $this->assertDatabaseCount('legacy_imports', 0);

        $this->artisan('legacy:import-firebase', ['organization' => $this->org->id, 'file' => $this->file])->assertSuccessful();
        $before = $this->inOrg(fn () => [Patient::count(), Invoice::count(), Payment::count(), Expense::count(), Appointment::count(), InventoryItem::first()->quantity]);

        $this->artisan('legacy:import-firebase', ['organization' => $this->org->id, 'file' => $this->file])->assertSuccessful();
        $after = $this->inOrg(fn () => [Patient::count(), Invoice::count(), Payment::count(), Expense::count(), Appointment::count(), InventoryItem::first()->quantity]);
        $this->assertSame($before, $after);
    }

    public function test_import_stays_inside_the_target_organization(): void
    {
        $other = $this->makeOrganization('dental_clinic');
        $this->artisan('legacy:import-firebase', ['organization' => $this->org->id, 'file' => $this->file])->assertSuccessful();

        app(TenantContext::class)->forOrganization($other, fn () => $this->assertSame(0, Patient::count() + Invoice::count()));
        $this->assertSame(0, \DB::table('legacy_imports')->where('organization_id', '!=', $this->org->id)->count());

        // Re-importing the same file into another organization is independent of the first.
        $this->artisan('legacy:import-firebase', ['organization' => $other->id, 'file' => $this->file])->assertSuccessful();
        app(TenantContext::class)->forOrganization($other, fn () => $this->assertSame(2, Patient::count()));

        $this->artisan('legacy:import-firebase', ['organization' => 'nope', 'file' => $this->file])->assertFailed();
        file_put_contents($this->file, '{"format":"other"}');
        $this->artisan('legacy:import-firebase', ['organization' => $this->org->id, 'file' => $this->file])->assertFailed();
    }
}
