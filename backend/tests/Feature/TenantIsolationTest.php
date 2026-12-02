<?php

namespace Tests\Feature;

use App\Models\Patient;
use App\Models\Role;
use App\Support\Tenancy\TenantContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The core promise of the platform: one organization can never read or change another's data.
 */
class TenantIsolationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
    }

    public function test_organization_cannot_see_or_modify_another_organizations_patients(): void
    {
        $orgA = $this->makeOrganization();
        $orgB = $this->makeOrganization();

        $this->actingAsUser($this->owner($orgA));
        $patientA = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->assertCreated()->json('data');

        $this->actingAsUser($this->owner($orgB));
        $this->getJson('/api/v1/patients')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/patients/{$patientA['id']}")->assertNotFound();
        $this->patchJson("/api/v1/patients/{$patientA['id']}", ['first_name' => 'Hacked'])->assertNotFound();
        $this->deleteJson("/api/v1/patients/{$patientA['id']}")->assertNotFound();

        $this->assertSame('Ali', app(TenantContext::class)->withoutTenant(fn () => Patient::find($patientA['id'])->first_name));
    }

    public function test_organization_id_in_request_body_is_ignored(): void
    {
        $orgA = $this->makeOrganization();
        $orgB = $this->makeOrganization();

        $this->actingAsUser($this->owner($orgB));
        $id = $this->postJson('/api/v1/patients', ['first_name' => 'Sara', 'organization_id' => $orgA->id])->assertCreated()->json('data.id');

        $this->assertSame($orgB->id, app(TenantContext::class)->withoutTenant(fn () => Patient::find($id)->organization_id));
    }

    public function test_file_numbers_are_sequential_per_organization(): void
    {
        $orgA = $this->makeOrganization();
        $orgB = $this->makeOrganization();

        $this->actingAsUser($this->owner($orgA));
        $this->postJson('/api/v1/patients', ['first_name' => 'A1'])->assertJsonPath('data.file_number', 'P-000001');
        $this->postJson('/api/v1/patients', ['first_name' => 'A2'])->assertJsonPath('data.file_number', 'P-000002');

        $this->actingAsUser($this->owner($orgB));
        $this->postJson('/api/v1/patients', ['first_name' => 'B1'])->assertJsonPath('data.file_number', 'P-000001');
    }

    public function test_cannot_assign_branch_or_role_of_another_organization(): void
    {
        $orgA = $this->makeOrganization();
        $orgB = $this->makeOrganization();
        $branchA = $orgA->branches()->first();

        $this->actingAsUser($this->owner($orgB));
        $this->postJson('/api/v1/patients', ['first_name' => 'X', 'branch_id' => $branchA->id])->assertUnprocessable()->assertJsonValidationErrors('branch_id');
        $this->patchJson("/api/v1/branches/{$branchA->id}", ['name' => 'x'])->assertNotFound();

        $staffA = $this->staff($orgA, 'receptionist');
        $this->patchJson("/api/v1/staff/{$staffA->id}", ['name' => 'x'])->assertNotFound();

        $roleA = Role::forOrganization($orgA->id)->where('code', 'receptionist')->first();
        $this->patchJson("/api/v1/roles/{$roleA->id}", ['name' => 'x'])->assertNotFound();
    }

    public function test_tenant_models_return_nothing_without_a_tenant(): void
    {
        $org = $this->makeOrganization();
        $this->actingAsUser($this->owner($org));
        $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->assertCreated();

        app(TenantContext::class)->set(null);
        $this->assertSame(0, Patient::count());
    }

    public function test_super_admin_cannot_use_tenant_api_to_read_patients(): void
    {
        $org = $this->makeOrganization();
        $this->actingAsUser($this->owner($org));
        $id = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');

        $this->actingAsUser($this->platformUser());
        $this->getJson('/api/v1/patients')->assertForbidden();
        $this->getJson("/api/v1/patients/{$id}")->assertForbidden();
    }

    public function test_staff_cannot_use_platform_api(): void
    {
        $this->actingAsUser($this->owner($this->makeOrganization()));

        $this->getJson('/api/v1/platform/dashboard')->assertForbidden();
        $this->getJson('/api/v1/platform/organizations')->assertForbidden();
    }
}
