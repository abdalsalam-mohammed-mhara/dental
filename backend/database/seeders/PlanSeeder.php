<?php

namespace Database\Seeders;

use App\Models\Module;
use App\Models\Plan;
use Illuminate\Database\Seeder;

/**
 * Starter plans so the platform is usable on first install. Prices are placeholders
 * (0) on purpose; the super admin sets real prices from the dashboard. Only creates
 * plans that do not exist yet, so it never overwrites edits made by the super admin.
 */
class PlanSeeder extends Seeder
{
    public function run(): void
    {
        $allModules = Module::where('is_core', false)->pluck('code')->all();

        $plans = [
            'basic' => [
                'name_ar' => 'الأساسية', 'name_en' => 'Basic', 'max_users' => 5, 'max_doctors' => 2, 'max_branches' => 1,
                'modules' => ['finance', 'dental_chart', 'aesthetics', 'physiotherapy'], 'sort_order' => 1,
            ],
            'professional' => [
                'name_ar' => 'الاحترافية', 'name_en' => 'Professional', 'max_users' => 20, 'max_doctors' => 10, 'max_branches' => 3,
                'modules' => ['finance', 'insurance', 'inventory', 'assets', 'dental_chart', 'aesthetics', 'physiotherapy', 'laboratory'], 'sort_order' => 2,
            ],
            'enterprise' => [
                'name_ar' => 'المؤسسات', 'name_en' => 'Enterprise', 'max_users' => null, 'max_doctors' => null, 'max_branches' => null,
                'modules' => $allModules, 'sort_order' => 3,
            ],
        ];

        foreach ($plans as $code => $def) {
            if (Plan::withTrashed()->where('code', $code)->exists()) {
                continue;
            }
            $modules = $def['modules'];
            unset($def['modules']);
            $plan = Plan::create($def + ['code' => $code, 'price' => 0, 'duration_days' => 30, 'trial_days' => 14]);
            $plan->modules()->sync(Module::whereIn('code', $modules)->pluck('id'));
        }
    }
}
