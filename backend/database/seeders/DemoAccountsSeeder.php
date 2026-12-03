<?php

namespace Database\Seeders;

use App\Models\Organization;
use App\Models\OrganizationType;
use App\Models\Patient;
use App\Models\Plan;
use App\Models\Role;
use App\Models\Service;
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

        // Demo branches (local/testing only): the demo branch manager runs MAIN + CITY, not BEACH.
        $city = $organization->branches()->firstOrCreate(['code' => 'CITY'], ['name' => 'فرع المدينة (تجريبي)', 'is_main' => false, 'is_active' => true]);
        $beach = $organization->branches()->firstOrCreate(['code' => 'BEACH'], ['name' => 'فرع الشاطئ (تجريبي)', 'is_main' => false, 'is_active' => true]);
        $branchesFor = [
            'org_owner' => [$branch->id, $city->id, $beach->id],
            'branch_manager' => [$branch->id, $city->id],
            'doctor' => [$branch->id, $city->id, $beach->id],
        ];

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

        DB::transaction(function () use ($tenantAccounts, $organization, $branch, $password, $branchesFor) {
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
                $user->branches()->sync($branchesFor[$roleCode] ?? [$branch->id]);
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
                // The clinic's treatment price list (as given by the clinic), for the reception desk.
                foreach ([
                    ['كشف عام', 25],
                    ['كشف متخصص', 50],
                    ['صوره اشعه (واحده)', 25],
                    ['صوره اشعه (صورتان)', 40],
                    ['3 صور اشعه او اكتر', 15],
                    ['تنظيف لثه باتلميع (سطحي)', 180],
                    ['تنظيف لثه بالتلميع (عميق)', 250],
                    ['تلميع اسنان فقط', 50],
                    ['تنظيف جيب لثوي', 50],
                    ['حشوه علاجيه زجاجيه', 90],
                    ['حشوه علاجيه كالسيوم MTA', 70],
                    ['حشوه تجميليه اماميه (1)', 180],
                    ['حشوه تجميليه اماميه (2)', 250],
                    ['حشوه فينير اماميه', 350],
                    ['حشوه اسنان خلفيه (1)', 120],
                    ['حشوه اسنان خلفيه (2)', 150],
                    ['حشوه اسنان خلفيه (3)', 200],
                    ['علاج عصب اطفال (جزئي)', 350],
                    ['علاج عصب اطفال (كامل)', 450],
                    ['تركيبه معدنيه (اطفال)', 150],
                    ['حافظه مسافه (اطفال)', 250],
                    ['خلع سن لبنيه', 50],
                    ['علاج عصب اسنان اماميه بالحشوه (بسيط)', 350],
                    ['علاج عصب اسنان اماميه بالحشوه (معقد)', 450],
                    ['علاج عصب اسنان خلفيه بالحشوه (بسيط)', 650],
                    ['علاج عصب اسنان خلفيه بالحشوه (معقد)', 750],
                    ['اعاده علاج عصب اسنان اماميه', 550],
                    ['اعاده علاج عصب اسنان خلفيه', 850],
                    ['اضافه دعامه', 200],
                    ['بناء سن متهالكه', 150],
                    ['تركيبه تابته زركون (1) (اكتر من سن)', 350],
                    ['تركيبه تابته زركون (2) (للسن الواحده)', 450],
                    ['تركيبه تابته زوليد (1) (اكتر من سن)', 500],
                    ['تركيبه تابته زوليد (2) (للسن الواحده)', 650],
                    ['تركيبه ايماكس فينير (للسن الواحده )', 850],
                    ['تركيب اسنان متحركه (1 او 2)', 250],
                    ['تركيب اسنان متحركه عدد (4)', 450],
                    ['تركيب طقم متحرك جزئ اكتر من(4) (للفك)', 650],
                    ['تركيب طقم متحرك (كاكل)', 950],
                    ['تبييض منزلي', 550],
                    ['تبييض كيميائي (ليزري)', 850],
                    ['تنظيف اسنان (فقط)', 100],
                    ['خلع انسان طفال', 70],
                    ['تبييض كيميائي (ليزري)(فك واحد)', 400],
                    ['خلع بسيط (للسن الواحده)', 120],
                    ['خلع بقايا جدور', 100],
                    ['لصقه تركيبه تابته', 50],
                    ['خلع ضرس عقل', 150],
                    ['خلع ضرس معقد', 180],
                    ['ازاله تصبغات(Antivet) (للسن لواحده)', 60],
                    ['اضافة ايفاريكس', 90],
                    ['علاج عصب (3)', 500],
                    ['مضاد كالسيوم', 70],
                    ['تركيبه مؤقته', 150],
                    ['خلع جراحي', 180],
                    ['لصقه اسنان', 70],
                    ['حشوه عصب (اطفال)', 350],
                    ['حشوه عصب', 250],
                    ['خلع جراحي (اطفال)', 120],
                ] as [$name, $price]) {
                    Service::firstOrCreate(['name' => $name], ['price' => $price, 'duration_minutes' => 30, 'is_active' => true]);
                }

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
