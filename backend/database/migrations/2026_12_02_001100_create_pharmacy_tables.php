<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Internal pharmacy (module: pharmacy). Additive only: new tables, nullable/defaulted columns
 * and one new permission, so existing data is untouched and no backup step is needed.
 *
 * - inventory_items.is_medication / sell_price: medicines are stock items, so purchases, counts,
 *   expiry and average cost reuse the inventory module.
 * - prescriptions / prescription_items: what the doctor prescribed. A line may name a drug that is
 *   not stocked (the patient buys it outside); only stocked lines can be dispensed.
 * - Dispensing is a stock movement of type "dispense" linked by stock_movements.prescription_id.
 * - prescriptions.write lets doctors prescribe; granted to existing doctor and owner roles.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('inventory_items', function (Blueprint $table) {
            $table->boolean('is_medication')->default(false);
            $table->decimal('sell_price', 12, 2)->nullable();
        });

        Schema::create('prescriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('number', 30);
            $table->string('status', 20)->default('active'); // active, partial, dispensed, cancelled
            $table->text('notes')->nullable();
            $table->timestamp('prescribed_at');
            $table->string('cancel_reason')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'status', 'prescribed_at']);
            $table->index(['organization_id', 'patient_id']);
            $table->index(['organization_id', 'doctor_id']);
        });

        Schema::create('prescription_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('prescription_id')->constrained()->cascadeOnDelete();
            $table->foreignId('inventory_item_id')->nullable()->constrained()->nullOnDelete();
            $table->string('drug_name', 150);
            $table->string('dose', 60)->nullable();
            $table->string('frequency', 60)->nullable();
            $table->string('duration', 60)->nullable();
            $table->string('route', 30)->nullable();
            $table->decimal('quantity', 10, 2)->default(1);
            $table->decimal('dispensed_quantity', 10, 2)->default(0);
            $table->string('instructions')->nullable();
            $table->timestamps();
        });

        Schema::table('stock_movements', function (Blueprint $table) {
            $table->foreignId('prescription_id')->nullable()->constrained()->nullOnDelete();
        });

        $now = now();
        DB::table('permissions')->updateOrInsert(
            ['code' => 'prescriptions.write'],
            ['scope' => 'tenant', 'module_code' => 'pharmacy', 'name_ar' => 'كتابة الوصفات الطبية', 'name_en' => 'Write prescriptions', 'updated_at' => $now, 'created_at' => $now],
        );
        $permId = DB::table('permissions')->where('code', 'prescriptions.write')->value('id');
        $roleIds = DB::table('roles')->whereIn('code', ['doctor', 'org_owner'])->whereNotNull('organization_id')->pluck('id');
        foreach ($roleIds as $roleId) {
            DB::table('permission_role')->insertOrIgnore(['role_id' => $roleId, 'permission_id' => $permId]);
        }
    }

    public function down(): void
    {
        $permId = DB::table('permissions')->where('code', 'prescriptions.write')->value('id');
        if ($permId) {
            DB::table('permission_role')->where('permission_id', $permId)->delete();
            DB::table('permissions')->where('id', $permId)->delete();
        }
        Schema::table('stock_movements', function (Blueprint $table) {
            $table->dropConstrainedForeignId('prescription_id');
        });
        Schema::dropIfExists('prescription_items');
        Schema::dropIfExists('prescriptions');
        Schema::table('inventory_items', function (Blueprint $table) {
            $table->dropColumn(['is_medication', 'sell_price']);
        });
    }
};
