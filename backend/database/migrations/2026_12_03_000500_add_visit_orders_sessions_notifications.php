<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Doctor ↔ reception workflow (additive; down() drops what up() adds):
 * - visit_orders / visit_order_items: what the doctor did (services on teeth, materials given),
 *   sent to the desk to be billed.
 * - appointments.started_at / finished_at: the session timer.
 * - staff_notifications: in-app notifications per staff member.
 * - invoice_doctor_transfers: an unpaid invoice moved to another doctor.
 * - patients.record_sharing + patient_record_shares: who sees the patient's full medical file.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('visit_orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained();
            $table->foreignId('doctor_id')->constrained('users');
            $table->foreignId('appointment_id')->nullable()->constrained()->nullOnDelete();
            $table->string('status', 12)->default('sent'); // sent | billed | cancelled
            $table->text('work_done')->nullable();
            $table->text('given')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('billed_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->string('cancel_reason')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'patient_id']);
        });

        Schema::create('visit_order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('visit_order_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 10); // service | product
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('inventory_item_id')->nullable()->constrained()->nullOnDelete();
            $table->string('description');
            $table->json('teeth')->nullable(); // Palmer codes: UR1 … LL8, URA … LLE
            $table->decimal('quantity', 10, 2)->default(1);
            $table->decimal('unit_price', 12, 2)->default(0);
            $table->timestamps();
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
        });

        Schema::create('staff_notifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('type', 40);
            $table->string('title');
            $table->string('body', 500)->nullable();
            $table->string('link')->nullable();
            $table->json('data')->nullable();
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'read_at']);
        });

        Schema::create('invoice_doctor_transfers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $table->foreignId('from_doctor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('to_doctor_id')->constrained('users');
            $table->string('reason')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('patients', function (Blueprint $table) {
            // all = every doctor treating the patient sees the whole file (as before);
            // separate = each doctor sees only his own records; selected = only the chosen doctors see it all.
            $table->string('record_sharing', 10)->default('all');
        });

        Schema::create('patient_record_shares', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('doctor_id')->constrained('users')->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['patient_id', 'doctor_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('patient_record_shares');
        Schema::table('patients', fn (Blueprint $table) => $table->dropColumn('record_sharing'));
        Schema::dropIfExists('invoice_doctor_transfers');
        Schema::dropIfExists('staff_notifications');
        Schema::table('appointments', fn (Blueprint $table) => $table->dropColumn(['started_at', 'finished_at']));
        Schema::dropIfExists('visit_order_items');
        Schema::dropIfExists('visit_orders');
    }
};
