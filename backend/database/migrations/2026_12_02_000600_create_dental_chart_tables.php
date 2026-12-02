<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Dental chart (odontogram) and treatment plans. Additive only: new tables plus one new
 * permission, so no backup step is needed to apply it.
 *
 * Medical-record rules:
 * - Chart findings are never deleted or edited. A wrong entry is voided with a reason; a
 *   treated finding is "resolved" and stays in the tooth's history.
 * - Treatment plan prices are frozen once the patient accepts the plan.
 * - A completed procedure is billed by linking it to an invoice line (invoice_item_id).
 *   If that invoice is voided the procedure counts as unbilled again.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('dental_chart_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->string('tooth', 2);                 // FDI notation: 11-48 permanent, 51-85 primary
            $table->string('surfaces', 10)->nullable(); // subset of "MODBL", stored in that order
            $table->string('condition', 30);
            $table->string('status', 10)->default('active'); // active, resolved, void
            $table->text('notes')->nullable();
            $table->dateTime('recorded_at');
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('resolved_at')->nullable();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('void_reason')->nullable();
            $table->dateTime('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['organization_id', 'patient_id', 'tooth']);
        });

        Schema::create('treatment_plans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('title');
            // draft, accepted, in_progress, completed, cancelled
            $table->string('status', 20)->default('draft');
            $table->text('notes')->nullable();
            $table->dateTime('accepted_at')->nullable();
            $table->dateTime('completed_at')->nullable();
            $table->string('cancel_reason')->nullable();
            $table->dateTime('cancelled_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['organization_id', 'patient_id', 'status']);
            $table->index(['organization_id', 'doctor_id', 'status']);
        });

        Schema::create('treatment_plan_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('treatment_plan_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('chart_entry_id')->nullable()->constrained('dental_chart_entries')->nullOnDelete();
            $table->string('description');
            $table->string('tooth', 2)->nullable();
            $table->string('surfaces', 10)->nullable();
            $table->unsignedSmallInteger('phase')->default(1);
            $table->decimal('price', 12, 2);
            $table->decimal('discount', 12, 2)->default(0);
            $table->string('status', 20)->default('planned'); // planned, completed, cancelled
            $table->text('notes')->nullable();
            $table->dateTime('completed_at')->nullable();
            $table->foreignId('completed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('appointment_id')->nullable()->constrained()->nullOnDelete();
            $table->string('cancel_reason')->nullable();
            $table->foreignId('invoice_item_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();

            $table->index(['organization_id', 'patient_id', 'status']);
        });

        // New permission "dental_chart.view": give it to every existing role that can already
        // write the chart, so nobody loses access when reading becomes its own permission.
        $now = now();
        DB::table('permissions')->updateOrInsert(
            ['code' => 'dental_chart.view'],
            ['scope' => 'tenant', 'module_code' => 'dental_chart', 'name_ar' => 'عرض مخطط الأسنان وخطط العلاج', 'name_en' => 'View dental chart & plans', 'updated_at' => $now, 'created_at' => $now],
        );
        $view = DB::table('permissions')->where('code', 'dental_chart.view')->value('id');
        $manage = DB::table('permissions')->where('code', 'dental_chart.manage')->value('id');
        if ($view && $manage) {
            $roleIds = DB::table('permission_role')->where('permission_id', $manage)->pluck('role_id');
            foreach ($roleIds as $roleId) {
                DB::table('permission_role')->insertOrIgnore(['role_id' => $roleId, 'permission_id' => $view]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('treatment_plan_items');
        Schema::dropIfExists('treatment_plans');
        Schema::dropIfExists('dental_chart_entries');
        $view = DB::table('permissions')->where('code', 'dental_chart.view')->value('id');
        if ($view) {
            DB::table('permission_role')->where('permission_id', $view)->delete();
            DB::table('permissions')->where('id', $view)->delete();
        }
    }
};
