<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Medical background on the patient file, and the permissions of files and consents for existing roles. */
return new class extends Migration
{
    private const PERMISSIONS = [
        // code => [ar, en, system roles that receive it]
        'attachments.view' => ['عرض مرفقات المريض', 'View patient files', ['org_owner', 'branch_manager', 'doctor', 'nurse', 'receptionist']],
        'attachments.manage' => ['رفع مرفقات المريض', 'Upload patient files', ['org_owner', 'branch_manager', 'doctor', 'receptionist']],
        'consents.manage' => ['إقرارات الموافقة', 'Consent forms', ['org_owner', 'branch_manager', 'doctor', 'receptionist']],
    ];

    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table) {
            $table->text('allergies')->nullable();
            $table->text('chronic_diseases')->nullable();
            $table->text('current_medications')->nullable();
            $table->text('medical_history')->nullable();
            $table->string('emergency_contact_name', 100)->nullable();
            $table->string('emergency_contact_phone', 30)->nullable();
        });

        // A fresh database gets its permissions from PermissionSeeder; an existing one is topped up here.
        if (! DB::table('permissions')->where('scope', 'tenant')->exists()) {
            return;
        }
        foreach (self::PERMISSIONS as $code => [$ar, $en, $roles]) {
            DB::table('permissions')->updateOrInsert(['code' => $code], [
                'scope' => 'tenant', 'module_code' => 'patients', 'name_ar' => $ar, 'name_en' => $en,
            ]);
            $id = DB::table('permissions')->where('code', $code)->value('id');
            $rows = DB::table('roles')->whereNotNull('organization_id')->whereIn('code', $roles)->pluck('id')
                ->map(fn ($role) => ['role_id' => $role, 'permission_id' => $id])->all();
            DB::table('permission_role')->insertOrIgnore($rows);
        }
    }

    public function down(): void
    {
        $ids = DB::table('permissions')->whereIn('code', array_keys(self::PERMISSIONS))->pluck('id');
        DB::table('permission_role')->whereIn('permission_id', $ids)->delete();
        DB::table('permissions')->whereIn('id', $ids)->delete();
        Schema::table('patients', fn (Blueprint $table) => $table->dropColumn([
            'allergies', 'chronic_diseases', 'current_medications', 'medical_history', 'emergency_contact_name', 'emergency_contact_phone',
        ]));
    }
};
