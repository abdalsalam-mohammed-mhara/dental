<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TenantPermissionsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
    }

    public function test_receptionist_can_register_patients_but_not_delete_or_manage_staff(): void
    {
        $org = $this->makeOrganization();
        $this->actingAsUser($this->staff($org, 'receptionist'));

        $id = $this->postJson('/api/v1/patients', ['first_name' => 'Mona', 'phone' => '0910000000'])->assertCreated()->json('data.id');
        $this->deleteJson("/api/v1/patients/{$id}")->assertForbidden();
        $this->getJson('/api/v1/staff')->assertForbidden();
        $this->getJson('/api/v1/roles')->assertForbidden();
    }

    public function test_owner_creates_custom_role_and_assigns_it(): void
    {
        $org = $this->makeOrganization();
        $this->actingAsUser($this->owner($org));

        $this->postJson('/api/v1/roles', ['code' => 'call_center', 'name' => 'مركز الاتصال', 'permissions' => ['patients.view', 'appointments.manage']])
            ->assertCreated();

        $user = $this->postJson('/api/v1/staff', [
            'name' => 'Agent', 'email' => 'agent@org.test', 'password' => 'Password123', 'roles' => ['call_center'],
        ])->assertCreated()->json('data');

        $this->actingAsUser(User::find($user['id']));
        $this->getJson('/api/v1/patients')->assertOk();
        $this->postJson('/api/v1/patients', ['first_name' => 'x'])->assertForbidden();
    }

    public function test_permissions_of_disabled_modules_are_not_granted(): void
    {
        $org = $this->makeOrganization('dental_clinic');
        $this->actingAsUser($this->owner($org));

        $this->postJson('/api/v1/roles', ['code' => 'ward', 'name' => 'Ward', 'permissions' => ['inpatient.manage', 'patients.view']])->assertCreated();
        $codes = Role::forOrganization($org->id)->where('code', 'ward')->first()->permissions()->pluck('code')->all();

        $this->assertSame(['patients.view'], $codes);
    }

    public function test_plan_doctor_limit_is_enforced(): void
    {
        $org = $this->makeOrganization('dental_clinic', 'basic'); // max_doctors = 2
        $this->actingAsUser($this->owner($org));

        foreach ([1, 2] as $i) {
            $this->postJson('/api/v1/staff', ['name' => "Dr {$i}", 'email' => "dr{$i}@org.test", 'password' => 'Password123', 'roles' => ['doctor']])->assertCreated();
        }
        $this->postJson('/api/v1/staff', ['name' => 'Dr 3', 'email' => 'dr3@org.test', 'password' => 'Password123', 'roles' => ['doctor']])
            ->assertUnprocessable()->assertJsonValidationErrors('plan');
    }

    public function test_plan_branch_limit_is_enforced(): void
    {
        $org = $this->makeOrganization('dental_clinic', 'basic'); // max_branches = 1
        $this->actingAsUser($this->owner($org));

        $this->postJson('/api/v1/branches', ['name' => 'Second', 'code' => 'B2'])->assertUnprocessable()->assertJsonValidationErrors('plan');
    }

    public function test_owner_cannot_remove_own_owner_role(): void
    {
        $org = $this->makeOrganization();
        $owner = $this->owner($org);
        $this->actingAsUser($owner);

        $this->patchJson("/api/v1/staff/{$owner->id}", ['roles' => ['doctor']])->assertUnprocessable();
    }

    public function test_deactivated_staff_is_locked_out(): void
    {
        $org = $this->makeOrganization();
        $nurse = $this->staff($org, 'nurse');

        $this->actingAsUser($this->owner($org));
        $this->patchJson("/api/v1/staff/{$nurse->id}", ['is_active' => false])->assertOk();

        $this->actingAsUser($nurse);
        $this->getJson('/api/v1/patients')->assertForbidden()->assertJsonPath('code', 'account_disabled');
    }

    public function test_support_ticket_flow_hides_internal_notes(): void
    {
        $org = $this->makeOrganization();
        $this->actingAsUser($this->owner($org));
        $ticketId = $this->postJson('/api/v1/support-tickets', ['subject' => 'مشكلة طباعة', 'category' => 'technical', 'body' => 'لا تطبع الفاتورة'])
            ->assertCreated()->json('data.id');

        $this->actingAsUser($this->platformUser('platform_support'));
        $this->postJson("/api/v1/platform/support-tickets/{$ticketId}/replies", ['body' => 'internal note', 'is_internal' => true])->assertCreated();
        $this->postJson("/api/v1/platform/support-tickets/{$ticketId}/replies", ['body' => 'جاري المعالجة'])->assertCreated();

        $this->actingAsUser($this->owner($org));
        $replies = $this->getJson("/api/v1/support-tickets/{$ticketId}")->assertOk()->json('data.replies');
        $this->assertCount(2, $replies); // original message + public reply
        $this->assertNotContains('internal note', array_column($replies, 'body'));

        $other = $this->makeOrganization();
        $this->actingAsUser($this->owner($other));
        $this->getJson("/api/v1/support-tickets/{$ticketId}")->assertNotFound();
    }
}
