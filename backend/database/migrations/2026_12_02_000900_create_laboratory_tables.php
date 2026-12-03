<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Laboratory (module: laboratory). New tables only, so no backup step.
 *
 * - lab_tests: the organization's test catalog with price, unit and reference range.
 * - lab_orders: one request for one patient: ordered → collected → completed, or cancelled.
 * - lab_order_items: one test of an order. Name, price, unit and range are copied from the
 *   catalog, so later catalog edits never change an existing report.
 * - Released results are never overwritten silently: a correction needs a reason and the
 *   previous value is kept in `history`.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lab_tests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('code', 30)->nullable();
            $table->string('name', 150);
            $table->string('category', 60)->nullable();
            $table->string('sample_type', 40)->nullable(); // blood, urine, swab…
            $table->string('unit', 30)->nullable();
            $table->string('reference_range', 120)->nullable();
            $table->decimal('price', 12, 2)->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['organization_id', 'code']);
            $table->index(['organization_id', 'is_active', 'name']);
        });

        Schema::create('lab_orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('number', 30);
            $table->string('status', 20)->default('ordered'); // ordered, collected, completed, cancelled
            $table->string('priority', 10)->default('routine'); // routine, urgent
            $table->text('clinical_notes')->nullable();
            $table->timestamp('ordered_at');
            $table->timestamp('collected_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('completed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('cancel_reason')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'status', 'ordered_at']);
            $table->index(['organization_id', 'patient_id']);
            $table->index(['organization_id', 'doctor_id']);
        });

        Schema::create('lab_order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lab_order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('lab_test_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 150);
            $table->string('unit', 30)->nullable();
            $table->string('reference_range', 120)->nullable();
            $table->decimal('price', 12, 2)->default(0);
            $table->string('result_value', 255)->nullable();
            $table->string('result_flag', 12)->nullable(); // normal, low, high, abnormal, critical
            $table->text('result_notes')->nullable();
            $table->timestamp('resulted_at')->nullable();
            $table->foreignId('resulted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->json('history')->nullable(); // corrections after release
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lab_order_items');
        Schema::dropIfExists('lab_orders');
        Schema::dropIfExists('lab_tests');
    }
};
