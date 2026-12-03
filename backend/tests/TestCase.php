<?php

namespace Tests;

use App\Models\Branch;
use App\Models\Organization;
use App\Models\OrganizationType;
use App\Models\Plan;
use App\Models\Role;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Database\Seeders\CatalogSeeder;
use Database\Seeders\PermissionSeeder;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Laravel\Sanctum\Sanctum;

abstract class TestCase extends BaseTestCase
{
    protected function seedCatalog(): void
    {
        $this->seed([CatalogSeeder::class, PermissionSeeder::class, PlanSeeder::class]);
    }

    protected function platformUser(string $role = 'super_admin'): User
    {
        $user = new User(['name' => 'Operator '.$role, 'email' => $role.uniqid().'@platform.test', 'password' => 'Secret-Password-123']);
        $user->user_type = User::TYPE_PLATFORM;
        $user->save();
        $user->roles()->attach(Role::platform()->where('code', $role)->value('id'));

        return $user;
    }

    protected function makeOrganization(string $type = 'dental_clinic', string $plan = 'enterprise', array $overrides = []): Organization
    {
        return app(OrganizationProvisioner::class)->create(array_replace_recursive([
            'name' => 'Org '.uniqid(),
            'organization_type_id' => OrganizationType::where('code', $type)->value('id'),
            'plan_id' => Plan::where('code', $plan)->value('id'),
            'owner' => ['name' => 'Owner', 'email' => 'owner'.uniqid().'@org.test', 'password' => 'Password123'],
        ], $overrides));
    }

    protected function owner(Organization $org): User
    {
        return User::where('organization_id', $org->id)->whereHas('roles', fn ($q) => $q->where('code', 'org_owner'))->firstOrFail();
    }

    /** A staff member assigned to the main branch (or the given branches; the first is their default). */
    protected function staff(Organization $org, string $role, array $branchIds = []): User
    {
        $branchIds = $branchIds ?: [Branch::withoutGlobalScopes()->where('organization_id', $org->id)->where('is_main', true)->value('id')];
        $user = new User(['name' => ucfirst($role), 'email' => $role.uniqid().'@org.test', 'password' => 'Password123', 'branch_id' => $branchIds[0]]);
        $user->user_type = User::TYPE_STAFF;
        $user->organization_id = $org->id;
        $user->save();
        $user->roles()->attach(Role::forOrganization($org->id)->where('code', $role)->value('id'));
        $user->branches()->sync($branchIds);

        return $user;
    }

    protected function actingAsUser(User $user): static
    {
        Sanctum::actingAs($user->fresh());

        return $this;
    }
}
