<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\Permission;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class TenantDashboardTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $reception;

    protected User $doctor;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-02 08:00:00'); // 10:00 in Tripoli (UTC+2)

        $this->org = $this->makeOrganization(overrides: ['timezone' => 'Africa/Tripoli']);
        $this->reception = $this->staff($this->org, 'receptionist');
        $this->doctor = $this->staff($this->org, 'doctor');
    }

    public function test_blocks_follow_permissions(): void
    {
        $this->actingAsUser($this->owner($this->org));
        $res = $this->getJson('/api/v1/dashboard')->assertOk();
        $res->assertJsonStructure(['appointments_today' => ['total', 'next'], 'patients' => ['total'], 'finance' => ['collected_today', 'outstanding', 'daily']]);
        $this->assertCount(30, $res->json('finance.daily'));

        // A doctor sees their own day, never money.
        $this->actingAsUser($this->doctor);
        $res = $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('appointments_today.scope', 'own');
        $this->assertArrayNotHasKey('finance', $res->json());
    }

    public function test_today_and_money_are_counted_in_the_organization_timezone(): void
    {
        $this->actingAsUser($this->reception);
        $patient = $this->postJson('/api/v1/patients', ['first_name' => 'Sara'])->json('data.id');

        // 23:30 Tripoli on Dec 2 = 21:30 UTC: still "today" locally.
        $this->postJson('/api/v1/appointments', ['patient_id' => $patient, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-02T23:30:00+02:00', 'duration_minutes' => 20])->assertCreated();
        // 00:30 Tripoli on Dec 3 = 22:30 UTC on Dec 2: tomorrow locally.
        $this->postJson('/api/v1/appointments', ['patient_id' => $patient, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-03T00:30:00+02:00', 'duration_minutes' => 20])->assertCreated();
        $this->postJson('/api/v1/payments', ['patient_id' => $patient, 'amount' => 40, 'method' => 'cash'])->assertCreated();

        $this->actingAsUser($this->owner($this->org));
        $this->getJson('/api/v1/dashboard')->assertOk()
            ->assertJsonPath('appointments_today.total', 1)
            ->assertJsonPath('finance.collected_today', '40.00')
            ->assertJsonPath('patients.total', 1);

        $this->actingAsUser($this->reception);
        $this->getJson('/api/v1/appointments?from=2026-12-02&to=2026-12-02')->assertOk()->assertJsonPath('total', 1);
        $this->getJson('/api/v1/appointments?from=2026-12-03&to=2026-12-03')->assertOk()->assertJsonPath('total', 1);
    }

    public function test_staff_manager_can_read_roles_but_not_change_them(): void
    {
        $manager = $this->staff($this->org, 'branch_manager');
        $manager->roles()->first()->permissions()->attach(Permission::where('code', 'staff.manage')->value('id'));
        $manager->flushPermissionCache();
        $this->actingAsUser($manager->fresh());

        $this->getJson('/api/v1/roles')->assertOk();
        $this->postJson('/api/v1/roles', ['code' => 'x', 'name' => 'X', 'permissions' => []])->assertForbidden();

        $this->actingAsUser($this->doctor);
        $this->getJson('/api/v1/roles')->assertForbidden();
    }
}
