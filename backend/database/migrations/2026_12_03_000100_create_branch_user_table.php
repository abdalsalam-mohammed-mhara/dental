<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Multi-branch staff access.
 *
 * - branch_user: the branches a staff member may work in (users.branch_id stays as the
 *   default/home branch and is always one of them).
 * - New tenant permission `branches.all`: access to every branch of the organization
 *   (given to every existing org_owner role). Everyone else is limited to branch_user.
 *
 * Non-destructive: only adds a table, a permission row and pivot rows. Backfill: each
 * existing staff member gets their current branch_id; staff without a branch get their
 * organization's main branch, so nobody silently loses access. down() drops only what
 * up() added.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_user', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['branch_id', 'user_id']);
            $table->index('user_id');
        });

        $now = now();

        // Staff without a home branch -> the organization's main branch.
        $mainBranches = DB::table('branches')->where('is_main', true)->whereNull('deleted_at')->pluck('id', 'organization_id');
        DB::table('users')->where('user_type', 'staff')->whereNull('branch_id')->whereNotNull('organization_id')->orderBy('id')
            ->each(function ($user) use ($mainBranches) {
                if ($branchId = $mainBranches[$user->organization_id] ?? null) {
                    DB::table('users')->where('id', $user->id)->update(['branch_id' => $branchId]);
                }
            });

        DB::table('users')->where('user_type', 'staff')->whereNotNull('branch_id')->orderBy('id')
            ->each(function ($user) use ($now) {
                DB::table('branch_user')->insertOrIgnore(['branch_id' => $user->branch_id, 'user_id' => $user->id, 'created_at' => $now, 'updated_at' => $now]);
            });

        // The permission is also in config/permissions.php (PermissionSeeder keeps it in sync).
        $permissionId = DB::table('permissions')->where('code', 'branches.all')->value('id');
        if (! $permissionId && DB::table('permissions')->exists()) {
            $permissionId = DB::table('permissions')->insertGetId([
                'code' => 'branches.all', 'scope' => 'tenant', 'module_code' => 'core',
                'name_ar' => 'الوصول إلى كل الفروع', 'name_en' => 'Access all branches',
                'created_at' => $now, 'updated_at' => $now,
            ]);
        }
        if ($permissionId) {
            DB::table('roles')->where('code', 'org_owner')->whereNotNull('organization_id')->pluck('id')
                ->each(fn ($roleId) => DB::table('permission_role')->insertOrIgnore(['permission_id' => $permissionId, 'role_id' => $roleId]));
        }
    }

    public function down(): void
    {
        $permissionId = DB::table('permissions')->where('code', 'branches.all')->value('id');
        if ($permissionId) {
            DB::table('permission_role')->where('permission_id', $permissionId)->delete();
            DB::table('permissions')->where('id', $permissionId)->delete();
        }
        Schema::dropIfExists('branch_user');
    }
};
