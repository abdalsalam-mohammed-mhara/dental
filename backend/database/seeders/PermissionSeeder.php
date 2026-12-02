<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;

/**
 * Syncs config/permissions.php into the permissions table and (re)creates platform roles.
 */
class PermissionSeeder extends Seeder
{
    public function run(): void
    {
        foreach (config('permissions.platform') as $code => [$ar, $en]) {
            Permission::updateOrCreate(['code' => $code], [
                'scope' => 'platform', 'module_code' => null, 'name_ar' => $ar, 'name_en' => $en,
            ]);
        }

        foreach (config('permissions.tenant') as $module => $permissions) {
            foreach ($permissions as $code => [$ar, $en]) {
                Permission::updateOrCreate(['code' => $code], [
                    'scope' => 'tenant', 'module_code' => $module, 'name_ar' => $ar, 'name_en' => $en,
                ]);
            }
        }

        foreach (config('permissions.platform_roles') as $code => $def) {
            $role = Role::updateOrCreate(
                ['organization_id' => null, 'code' => $code],
                ['name' => $def['name'], 'is_system' => true],
            );
            $ids = $def['permissions'] === ['*']
                ? Permission::where('scope', 'platform')->pluck('id')
                : Permission::whereIn('code', $def['permissions'])->pluck('id');
            $role->permissions()->sync($ids);
        }
    }
}
