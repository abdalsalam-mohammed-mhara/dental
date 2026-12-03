<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Doctor commissions (additive only: nullable columns and one new permission, so no backup step).
 *
 * - users.commission_rate: the doctor's default share, in percent.
 * - services.commission_rate: optional per-service override (e.g. 0% for lab work or materials).
 * - invoice_items.commission_rate: the rate frozen when the line is billed, so changing a rate
 *   later never rewrites past commissions. Lines billed before this migration have NULL and the
 *   report uses the current rates for them.
 * - The share is earned on money actually collected for the invoice (as in the previous system).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->decimal('commission_rate', 5, 2)->nullable());
        Schema::table('services', fn (Blueprint $t) => $t->decimal('commission_rate', 5, 2)->nullable());
        Schema::table('invoice_items', fn (Blueprint $t) => $t->decimal('commission_rate', 5, 2)->nullable());

        $now = now();
        DB::table('permissions')->updateOrInsert(
            ['code' => 'commissions.view_own'],
            ['scope' => 'tenant', 'module_code' => 'finance', 'name_ar' => 'عرض عمولته', 'name_en' => 'View own commission', 'updated_at' => $now, 'created_at' => $now],
        );
        $permission = DB::table('permissions')->where('code', 'commissions.view_own')->value('id');
        // Existing doctors and owners get it; owners hold every permission as rows.
        $roleIds = DB::table('roles')->whereNotNull('organization_id')->whereIn('code', ['doctor', 'org_owner'])->pluck('id');
        foreach ($roleIds as $roleId) {
            DB::table('permission_role')->insertOrIgnore(['role_id' => $roleId, 'permission_id' => $permission]);
        }
    }

    public function down(): void
    {
        Schema::table('invoice_items', fn (Blueprint $t) => $t->dropColumn('commission_rate'));
        Schema::table('services', fn (Blueprint $t) => $t->dropColumn('commission_rate'));
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn('commission_rate'));
        $id = DB::table('permissions')->where('code', 'commissions.view_own')->value('id');
        if ($id) {
            DB::table('permission_role')->where('permission_id', $id)->delete();
            DB::table('permissions')->where('id', $id)->delete();
        }
    }
};
