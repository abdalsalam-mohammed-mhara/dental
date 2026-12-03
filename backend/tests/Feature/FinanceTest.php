<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $accountant;

    protected User $reception;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 10:00:00'); // 12:00 in Tripoli

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->accountant = $this->staff($this->org, 'accountant');
        $this->reception = $this->staff($this->org, 'receptionist');
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
    }

    protected function account(array $data = [])
    {
        return $this->postJson('/api/v1/cash-accounts', ['name' => 'الخزينة', 'type' => 'cash', 'opening_balance' => 100, ...$data]);
    }

    protected function expense(array $data = [])
    {
        return $this->postJson('/api/v1/expenses', ['spent_on' => '2026-12-10', 'category' => 'إيجار', 'description' => 'إيجار ديسمبر', 'amount' => 300, 'method' => 'cash', ...$data]);
    }

    protected function balance(int $id): string
    {
        return collect($this->getJson('/api/v1/cash-accounts')->json('data'))->firstWhere('id', $id)['balance'];
    }

    public function test_account_balance_follows_receipts_expenses_and_movements(): void
    {
        $cash = $this->account()->assertCreated()->json('data.id');
        $bank = $this->account(['name' => 'مصرف', 'type' => 'bank', 'opening_balance' => 0])->json('data.id');

        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 250, 'method' => 'cash', 'cash_account_id' => $cash])->assertCreated();
        $this->expense(['amount' => 80.5, 'cash_account_id' => $cash])->assertCreated()->assertJsonPath('data.number', 'EXP-2026-000001');
        $this->postJson("/api/v1/cash-accounts/{$cash}/movements", ['type' => 'deposit', 'amount' => 20, 'moved_on' => '2026-12-11', 'description' => 'إيداع'])->assertCreated();
        $this->postJson('/api/v1/cash-transfers', ['from_account_id' => $cash, 'to_account_id' => $bank, 'amount' => 200, 'moved_on' => '2026-12-12', 'description' => 'إيداع بالمصرف'])->assertCreated();

        $this->assertSame('89.50', $this->balance($cash)); // 100 + 250 - 80.50 + 20 - 200
        $this->assertSame('200.00', $this->balance($bank));

        $st = $this->getJson("/api/v1/cash-accounts/{$cash}/statement?from=2026-12-11")->assertOk();
        // Before the 11th only the opening balance and the expense of the 10th (the receipt is dated today).
        $st->assertJsonPath('data.opening_balance', '19.50')->assertJsonPath('data.closing_balance', '89.50')->assertJsonCount(3, 'data.entries');
    }

    public function test_voiding_a_transfer_voids_both_sides_and_expenses_leave_balance(): void
    {
        $cash = $this->account()->json('data.id');
        $bank = $this->account(['name' => 'مصرف', 'type' => 'bank', 'opening_balance' => 0])->json('data.id');
        $this->postJson('/api/v1/cash-transfers', ['from_account_id' => $cash, 'to_account_id' => $bank, 'amount' => 60, 'moved_on' => '2026-12-12', 'description' => 'x']);
        $movementId = $this->getJson("/api/v1/cash-accounts/{$bank}/statement")->json('data.entries.0.id');

        $this->postJson("/api/v1/cash-movements/{$movementId}/void", ['reason' => 'خطأ'])->assertOk();
        $this->assertSame('100.00', $this->balance($cash));
        $this->assertSame('0.00', $this->balance($bank));

        $expense = $this->expense(['amount' => 40, 'cash_account_id' => $cash])->json('data.id');
        $this->assertSame('60.00', $this->balance($cash));
        $this->postJson("/api/v1/expenses/{$expense}/void")->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson("/api/v1/expenses/{$expense}/void", ['reason' => 'مكرر'])->assertOk()->assertJsonPath('data.status', 'void');
        $this->assertSame('100.00', $this->balance($cash));
        $this->postJson("/api/v1/expenses/{$expense}/void", ['reason' => 'مرة أخرى'])->assertUnprocessable();
    }

    public function test_opening_balance_is_locked_once_the_account_is_used(): void
    {
        $cash = $this->account()->json('data.id');
        $this->patchJson("/api/v1/cash-accounts/{$cash}", ['opening_balance' => 150])->assertOk();
        $this->expense(['cash_account_id' => $cash]);
        $this->patchJson("/api/v1/cash-accounts/{$cash}", ['opening_balance' => 500])->assertUnprocessable();
        $this->patchJson("/api/v1/cash-accounts/{$cash}", ['name' => 'الخزينة الرئيسية'])->assertOk();
    }

    public function test_permissions_on_accounts_and_expenses(): void
    {
        $cash = $this->account()->json('data.id');

        // Reception can pick an account when receiving money, without seeing balances.
        $this->actingAsUser($this->reception);
        $this->getJson('/api/v1/cash-accounts')->assertOk()->assertJsonMissingPath('data.0.balance')->assertJsonPath('data.0.id', $cash);
        $this->expense()->assertForbidden();
        $this->getJson('/api/v1/reports/financial')->assertForbidden();
        $this->postJson("/api/v1/cash-accounts/{$cash}/movements", ['type' => 'withdrawal', 'amount' => 1, 'moved_on' => '2026-12-12', 'description' => 'x'])->assertForbidden();

        // The accountant manages expenses and reads reports.
        $this->actingAsUser($this->accountant);
        $this->expense()->assertCreated();
        $this->getJson('/api/v1/cash-accounts')->assertJsonPath('data.0.balance', '100.00');
        $this->getJson('/api/v1/reports/financial')->assertOk();

        // Another organization sees none of it.
        $this->actingAsUser($this->owner($this->makeOrganization()));
        $this->getJson("/api/v1/cash-accounts/{$cash}/statement")->assertNotFound();
        $this->getJson('/api/v1/expenses')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 1, 'method' => 'cash'])->assertUnprocessable();
    }

    public function test_financial_report_in_clinic_days(): void
    {
        $doctor = $this->staff($this->org, 'doctor');
        $service = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 150])->json('data.id');
        $inv = $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $doctor->id, 'commission_rate' => 50, 'discount' => 10, 'items' => [
            ['service_id' => $service, 'quantity' => 2, 'discount' => 20],
        ]])->assertCreated();
        $this->assertSame('270.00', $inv->json('data.total'));
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 100, 'method' => 'card'])->assertCreated();
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 50, 'method' => 'cash'])->assertCreated();
        $this->expense(['spent_on' => '2026-12-15', 'amount' => 30, 'category' => 'كهرباء']);
        $this->expense(['spent_on' => '2026-11-30', 'amount' => 999]); // outside the period

        // 2026-12-15 23:30 Tripoli = 21:30 UTC, still the 15th for the clinic.
        Carbon::setTestNow('2026-12-15 21:30:00');
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 20, 'method' => 'cash'])->assertCreated();

        $r = $this->getJson('/api/v1/reports/financial?from=2026-12-01&to=2026-12-15')->assertOk();
        $r->assertJsonPath('data.summary.invoiced', '270.00')
            ->assertJsonPath('data.summary.discounts', '30.00')
            ->assertJsonPath('data.summary.collected', '170.00')
            ->assertJsonPath('data.summary.expenses', '30.00')
            ->assertJsonPath('data.summary.net', '140.00')
            ->assertJsonPath('data.outstanding.total', '100.00')
            ->assertJsonPath('data.outstanding.buckets.0_30', '100.00')
            ->assertJsonPath('data.by_doctor.0.name', $doctor->name)
            ->assertJsonPath('data.by_service.0.quantity', 2)
            ->assertJsonPath('data.by_service.0.total', '280.00')
            ->assertJsonPath('data.expenses_by_category.0.category', 'كهرباء')
            ->assertJsonCount(15, 'data.daily');
        $this->assertSame('170.00', collect($r->json('data.daily'))->firstWhere('date', '2026-12-15')['collected']);
        $methods = collect($r->json('data.collections_by_method'))->keyBy('method');
        $this->assertSame('100.00', $methods['card']['total']);
        $this->assertSame('70.00', $methods['cash']['total']);

        $this->getJson('/api/v1/reports/financial?from=2025-01-01&to=2026-12-15')->assertUnprocessable();
    }
}
