<?php

namespace Database\Seeders;

use App\Models\Organization;
use App\Models\OrganizationType;
use App\Models\Patient;
use App\Models\Plan;
use App\Models\Role;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DemoAccountsSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment(['local', 'testing']) || ! filter_var(env('DEMO_ACCOUNTS', false), FILTER_VALIDATE_BOOLEAN)) {
            $this->command?->warn('Demo accounts skipped: set DEMO_ACCOUNTS=true in a local or testing environment.');

            return;
        }

        $this->call([CatalogSeeder::class, PermissionSeeder::class, PlanSeeder::class]);

        $password = env('DEMO_ACCOUNTS_PASSWORD', '12345678');
        $organization = Organization::withTrashed()->where('slug', 'demo-clinic')->first();

        if (! $organization) {
            $organization = app(OrganizationProvisioner::class)->create([
                'name' => 'عيادة تجريبية',
                'slug' => 'demo-clinic',
                'organization_type_id' => OrganizationType::where('code', 'hospital')->value('id'),
                'plan_id' => Plan::where('code', 'enterprise')->value('id'),
                'trial' => true,
                'owner' => [
                    'name' => 'مدير المؤسسة التجريبي',
                    'email' => 'demo.owner@example.test',
                    'password' => $password,
                ],
            ]);
        } elseif ($organization->trashed()) {
            $organization->restore();
        }

        app(OrganizationProvisioner::class)->createDefaultRoles($organization);

        $branch = $organization->branches()->firstOrCreate(
            ['code' => 'MAIN'],
            ['name' => 'الفرع الرئيسي', 'is_main' => true, 'is_active' => true],
        );

        $tenantAccounts = [
            'org_owner' => ['demo.owner@example.test', 'مدير المؤسسة التجريبي'],
            'branch_manager' => ['demo.manager@example.test', 'مدير الفرع التجريبي'],
            'doctor' => ['demo.doctor@example.test', 'الطبيب التجريبي'],
            'nurse' => ['demo.nurse@example.test', 'الممرض التجريبي'],
            'receptionist' => ['demo.reception@example.test', 'موظف الاستقبال التجريبي'],
            'accountant' => ['demo.accountant@example.test', 'المحاسب التجريبي'],
            'inventory_manager' => ['demo.inventory@example.test', 'مسؤول المخزون التجريبي'],
            'lab_technician' => ['demo.lab@example.test', 'فني المختبر التجريبي'],
            'employee' => ['demo.employee@example.test', 'الموظف التجريبي'],
        ];

        DB::transaction(function () use ($tenantAccounts, $organization, $branch, $password) {
            foreach ($tenantAccounts as $roleCode => [$email, $name]) {
                $role = Role::forOrganization($organization->id)->where('code', $roleCode)->firstOrFail();
                $user = User::withTrashed()->firstOrNew(['email' => $email]);

                if ($user->trashed()) {
                    $user->restore();
                }

                $user->fill([
                    'name' => $name,
                    'email' => $email,
                    'username' => 'demo_'.$roleCode,
                    'password' => $password,
                    'branch_id' => $branch->id,
                ]);
                $user->user_type = User::TYPE_STAFF;
                $user->organization_id = $organization->id;
                $user->is_active = true;
                $user->save();
                $user->roles()->sync([$role->id]);
            }
        });

        // Patient-portal demo: a patient file with its own portal account.
        app(TenantContext::class)->forOrganization($organization, function () use ($organization, $branch, $password) {
            DB::transaction(function () use ($organization, $branch, $password) {
                $patient = Patient::withTrashed()->firstOrNew(['file_number' => 'DEMO-PT1']);
                $patient->fill(['first_name' => 'مريض', 'last_name' => 'البوابة التجريبي', 'gender' => 'male', 'branch_id' => $branch->id]);
                $patient->deleted_at = null;
                $patient->save();

                $user = User::withTrashed()->firstOrNew(['email' => 'demo.patient@example.test']);
                if ($user->trashed()) {
                    $user->restore();
                }
                $user->fill(['name' => 'مريض البوابة التجريبي', 'email' => 'demo.patient@example.test', 'password' => $password, 'branch_id' => null]);
                $user->user_type = User::TYPE_PATIENT;
                $user->organization_id = $organization->id;
                $user->is_active = true;
                $user->save();
                $user->roles()->sync([]);
                $patient->forceFill(['user_id' => $user->id])->save();
            });
        });

        $platformAccounts = [
            'super_admin' => ['demo.platform-admin@example.test', 'مدير المنصة التجريبي'],
            'platform_support' => ['demo.platform-support@example.test', 'دعم المنصة التجريبي'],
            'platform_finance' => ['demo.platform-finance@example.test', 'مالية المنصة التجريبية'],
        ];

        DB::transaction(function () use ($platformAccounts, $password) {
            foreach ($platformAccounts as $roleCode => [$email, $name]) {
                $role = Role::platform()->where('code', $roleCode)->firstOrFail();
                $user = User::withTrashed()->firstOrNew(['email' => $email]);

                if ($user->trashed()) {
                    $user->restore();
                }

                $user->fill([
                    'name' => $name,
                    'email' => $email,
                    'password' => $password,
                    'branch_id' => null,
                ]);
                $user->user_type = User::TYPE_PLATFORM;
                $user->organization_id = null;
                $user->is_active = true;
                $user->save();
                $user->roles()->sync([$role->id]);
            }
        });

        $this->command?->info('Demo accounts created/updated. Password: '.$password);
    }
}
