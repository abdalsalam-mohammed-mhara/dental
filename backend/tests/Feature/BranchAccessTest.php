<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * Multi-branch access: org owners (branches.all) switch between every branch; everyone else
 * only sees and writes to the branches assigned to them; nobody can widen their own access.
 */
class BranchAccessTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected int $a;

    protected int $b;

    protected int $c;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-02 08:00:00');

        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->a = Branch::withoutGlobalScopes()->where('organization_id', $this->org->id)->where('is_main', true)->value('id');

        $this->actingAsUser($this->owner);
        $this->b = $this->postJson('/api/v1/branches', ['name' => 'فرع ب', 'code' => 'B'])->assertCreated()->json('data.id');
        $this->c = $this->postJson('/api/v1/branches', ['name' => 'فرع ج', 'code' => 'C'])->assertCreated()->json('data.id');
        $this->doctor = $this->staff($this->org, 'doctor', [$this->a, $this->b, $this->c]);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
    }

    /** Owner books one appointment in the given branch; returns its id. */
    protected function bookIn(int $branchId, string $at): int
    {
        $this->actingAsUser($this->owner);

        return $this->postJson('/api/v1/appointments', [
            'patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => $at, 'duration_minutes' => 30, 'branch_id' => $branchId,
        ])->assertCreated()->json('data.id');
    }

    public function test_one_branch_at_a_time_manager_sees_only_assigned_branches_and_owner_can_switch(): void
    {
        $inA = $this->bookIn($this->a, '2026-12-03 09:00');
        $inB = $this->bookIn($this->b, '2026-12-03 10:00');
        $inC = $this->bookIn($this->c, '2026-12-03 11:00');

        // Owner: never a mixed view — the default branch, or the one chosen.
        $this->getJson('/api/v1/appointments')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $inA);
        $this->getJson('/api/v1/appointments', ['X-Branch-Id' => 'all'])->assertForbidden();
        $this->getJson('/api/v1/appointments', ['X-Branch-Id' => (string) $this->c])->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $inC);

        // Manager of A and B.
        $manager = $this->staff($this->org, 'branch_manager', [$this->a, $this->b]);
        $this->actingAsUser($manager);
        $this->getJson('/api/v1/appointments')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $inA);
        $this->getJson('/api/v1/appointments', ['X-Branch-Id' => (string) $this->b])->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $inB);
        $this->getJson('/api/v1/appointments', ['X-Branch-Id' => (string) $this->c])->assertForbidden()->assertJsonPath('code', 'branch_forbidden');
        $this->getJson('/api/v1/appointments', ['X-Branch-Id' => 'abc'])->assertForbidden();
        $this->getJson("/api/v1/appointments/{$inC}")->assertNotFound();

        // Branch list and switcher context only show their branches.
        $this->getJson('/api/v1/branches')->assertOk()->assertJsonCount(2, 'data');
        $me = $this->getJson('/api/v1/me')->assertOk();
        $me->assertJsonPath('context.all_branches', false);
        $this->assertEqualsCanonicalizing([$this->a, $this->b], collect($me->json('context.branches'))->pluck('id')->all());

        $this->actingAsUser($this->owner);
        $this->getJson('/api/v1/me')->assertJsonPath('context.all_branches', true)->assertJsonCount(3, 'context.branches');
    }

    public function test_cannot_write_into_an_unassigned_branch_and_new_records_get_the_selected_branch(): void
    {
        $reception = $this->staff($this->org, 'receptionist', [$this->a, $this->b]);
        $this->actingAsUser($reception);
        $payload = ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'duration_minutes' => 30];

        $this->postJson('/api/v1/appointments', [...$payload, 'starts_at' => '2026-12-03 09:00', 'branch_id' => $this->c])->assertForbidden();

        $this->postJson('/api/v1/appointments', [...$payload, 'starts_at' => '2026-12-03 10:00'])->assertCreated()->assertJsonPath('data.branch_id', $this->a);
        $this->postJson('/api/v1/appointments', [...$payload, 'starts_at' => '2026-12-03 11:00'], ['X-Branch-Id' => (string) $this->b])
            ->assertCreated()->assertJsonPath('data.branch_id', $this->b);

        // Doctors list follows the selected branch.
        $other = $this->staff($this->org, 'doctor', [$this->c]);
        $ids = collect($this->getJson('/api/v1/doctors')->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($this->doctor->id));
        $this->assertFalse($ids->contains($other->id));
    }

    public function test_patient_files_are_shared_but_listed_per_branch(): void
    {
        $this->postJson('/api/v1/patients', ['first_name' => 'Zaid', 'branch_id' => $this->c])->assertCreated();
        $manager = $this->staff($this->org, 'branch_manager', [$this->a]);
        $this->actingAsUser($manager);

        $names = collect($this->getJson('/api/v1/patients')->json('data'))->pluck('first_name');
        $this->assertFalse($names->contains('Zaid'));
        // A search covers the whole organization (no duplicate files for returning patients).
        $this->getJson('/api/v1/patients?search=Zaid')->assertOk()->assertJsonCount(1, 'data');
        // Registering a patient into a branch that is not theirs is refused.
        $this->postJson('/api/v1/patients', ['first_name' => 'X', 'branch_id' => $this->c])->assertForbidden();
    }

    public function test_owner_assigns_several_branches_to_one_staff_member(): void
    {
        $user = $this->staff($this->org, 'branch_manager', [$this->a]);

        $this->patchJson("/api/v1/staff/{$user->id}", ['branch_ids' => [$this->b, $this->c], 'branch_id' => $this->c])
            ->assertOk()->assertJsonPath('data.branch.id', $this->c)->assertJsonCount(2, 'data.branches');
        $this->assertEqualsCanonicalizing([$this->b, $this->c], $user->fresh()->branches->pluck('id')->all());

        // The default branch is always one of the assigned ones.
        $this->patchJson("/api/v1/staff/{$user->id}", ['branch_ids' => [$this->a]])->assertOk()->assertJsonPath('data.branch.id', $this->a);

        $this->actingAsUser($user->fresh());
        $this->getJson('/api/v1/appointments', ['X-Branch-Id' => (string) $this->b])->assertForbidden();
    }

    public function test_restricted_staff_manager_cannot_escalate(): void
    {
        $this->postJson('/api/v1/roles', [
            'code' => 'supervisor', 'name' => 'مشرف',
            'permissions' => ['dashboard.view', 'staff.view', 'staff.manage', 'roles.manage', 'appointments.view'],
        ])->assertCreated();
        $supervisor = $this->staff($this->org, 'supervisor', [$this->a, $this->b]);
        $onlyC = $this->staff($this->org, 'receptionist', [$this->c]);
        $inAandC = $this->staff($this->org, 'receptionist', [$this->a, $this->c]);
        $this->actingAsUser($supervisor);

        $new = ['name' => 'New', 'email' => 'new@org.test', 'password' => 'Password123', 'roles' => ['employee']];
        $this->postJson('/api/v1/staff', [...$new, 'branch_ids' => [$this->c]])->assertForbidden();
        $this->postJson('/api/v1/staff', [...$new, 'roles' => ['org_owner'], 'branch_ids' => [$this->a]])->assertForbidden();
        $this->postJson('/api/v1/staff', [...$new, 'branch_ids' => [$this->b]])->assertCreated()->assertJsonPath('data.branch.id', $this->b);

        // Staff list: only people of their branches.
        $ids = collect($this->getJson('/api/v1/staff?per_page=100')->json('data'))->pluck('id');
        $this->assertFalse($ids->contains($onlyC->id));
        $this->patchJson("/api/v1/staff/{$onlyC->id}", ['name' => 'X'])->assertNotFound();
        $this->patchJson("/api/v1/staff/{$this->owner->id}", ['name' => 'X'])->assertForbidden();

        // Editing someone shared: their branch outside the editor's scope is kept.
        $this->patchJson("/api/v1/staff/{$inAandC->id}", ['branch_ids' => [$this->b]])->assertOk();
        $this->assertEqualsCanonicalizing([$this->b, $this->c], $inAandC->fresh()->branches->pluck('id')->all());

        // Cannot mint a role with permissions they do not hold (e.g. all branches).
        $this->postJson('/api/v1/roles', ['code' => 'boss', 'name' => 'Boss', 'permissions' => ['branches.all']])->assertForbidden();
        $this->assertFalse($supervisor->fresh()->hasAllBranches());
    }

    public function test_staff_whose_branches_are_all_inactive_are_blocked(): void
    {
        $user = $this->staff($this->org, 'receptionist', [$this->b]);
        $this->patchJson("/api/v1/branches/{$this->b}", ['is_active' => false])->assertOk();

        $this->actingAsUser($user);
        $this->getJson('/api/v1/patients')->assertStatus(423)->assertJsonPath('code', 'branch_inactive');
    }
}
