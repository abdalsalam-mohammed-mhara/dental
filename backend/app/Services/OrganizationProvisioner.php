<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Organization;
use App\Models\OrganizationType;
use App\Models\Permission;
use App\Models\Plan;
use App\Models\Role;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Creates a complete, ready-to-use organization in one transaction:
 * organization → main branch → default roles → owner account → subscription + modules.
 * The organization type decides which modules (and therefore which screens) it gets.
 */
class OrganizationProvisioner
{
    public function __construct(
        protected SubscriptionService $subscriptions,
        protected AuditLogger $audit,
        protected TenantContext $tenant,
    ) {}

    /**
     * @param  array{name:string, organization_type_id:int, plan_id:int, owner:array{name:string,email:string,password:string,phone?:string}, trial?:bool, branch_name?:string}  $data
     */
    public function create(array $data): Organization
    {
        return DB::transaction(function () use ($data) {
            $type = OrganizationType::findOrFail($data['organization_type_id']);
            $plan = Plan::findOrFail($data['plan_id']);

            $org = Organization::create([
                'organization_type_id' => $type->id,
                'name' => $data['name'],
                'slug' => $this->uniqueSlug($data['slug'] ?? $data['name']),
                'email' => $data['email'] ?? null,
                'phone' => $data['phone'] ?? null,
                'country' => $data['country'] ?? 'LY',
                'city' => $data['city'] ?? null,
                'address' => $data['address'] ?? null,
                'locale' => $data['locale'] ?? 'ar',
                'currency' => $data['currency'] ?? 'LYD',
                'timezone' => $data['timezone'] ?? 'Africa/Tripoli',
            ]);
            $org->status = Organization::STATUS_ACTIVE;
            $org->save();

            $this->subscriptions->subscribe($org, $plan, [
                'trial' => $data['trial'] ?? false,
                'starts_at' => $data['starts_at'] ?? null,
                'ends_at' => $data['ends_at'] ?? null,
                'coupon_code' => $data['coupon_code'] ?? null,
            ]);

            $this->tenant->forOrganization($org, function () use ($org, $data) {
                $branch = Branch::create([
                    'name' => $data['branch_name'] ?? 'الفرع الرئيسي',
                    'code' => 'MAIN',
                    'city' => $data['city'] ?? null,
                    'is_main' => true,
                    'is_active' => true,
                ]);

                $this->createDefaultRoles($org);

                $owner = new User([
                    'name' => $data['owner']['name'],
                    'email' => $data['owner']['email'],
                    'phone' => $data['owner']['phone'] ?? null,
                    'password' => $data['owner']['password'],
                    'branch_id' => $branch->id,
                    'locale' => $org->locale,
                ]);
                $owner->user_type = User::TYPE_STAFF;
                $owner->organization_id = $org->id;
                $owner->save();
                $owner->roles()->attach(Role::forOrganization($org->id)->where('code', 'org_owner')->value('id'));
                $owner->branches()->attach($branch->id);
            });

            $this->audit->log('organization.created', $org, "إنشاء {$type->name_ar}: {$org->name}", [], [
                'name' => $org->name, 'type' => $type->code, 'plan' => $plan->code, 'owner_email' => $data['owner']['email'],
            ], $org->id);

            return $org->fresh(['type', 'currentSubscription.plan']);
        });
    }

    /** Create (or top up) the default roles from config/permissions.php for one organization. */
    public function createDefaultRoles(Organization $org): void
    {
        $tenantPermissions = Permission::where('scope', 'tenant')->get(['id', 'code']);

        foreach (config('permissions.default_roles') as $code => $def) {
            $role = Role::firstOrCreate(
                ['organization_id' => $org->id, 'code' => $code],
                ['name' => $def['name'], 'is_system' => true],
            );
            $ids = $def['permissions'] === ['*']
                ? $tenantPermissions->pluck('id')
                : $tenantPermissions->whereIn('code', $def['permissions'])->pluck('id');
            $role->permissions()->syncWithoutDetaching($ids);
        }
    }

    protected function uniqueSlug(string $source): string
    {
        $base = Str::slug($source) ?: 'org';
        $base = substr($base, 0, 60);
        $slug = $base;
        $i = 1;
        while (Organization::withTrashed()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.(++$i);
        }

        return $slug;
    }
}
