<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Health insurance (module: insurance). New tables plus one nullable column, so no backup step.
 *
 * - insurance_companies: insurers the organization works with and their default coverage.
 * - patient_insurances: a patient's policy card with one insurer (member number, coverage, validity, annual limit).
 * - insurance_claims: a claim for one invoice: draft → submitted → approved / rejected, or cancelled.
 *   The insurer's money is a normal receipt (method "insurance") on that invoice, linked by
 *   payments.insurance_claim_id, so the invoice balance, cash accounts and reports stay one truth.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('insurance_companies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 150);
            $table->string('code', 30)->nullable();
            $table->string('contact_name', 120)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('email', 150)->nullable();
            $table->decimal('default_coverage', 5, 2)->default(100); // percent
            $table->unsignedSmallInteger('payment_terms_days')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['organization_id', 'code']);
            $table->index(['organization_id', 'is_active', 'name']);
        });

        Schema::create('patient_insurances', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('insurance_company_id')->constrained()->restrictOnDelete();
            $table->string('member_number', 60);
            $table->string('policy_number', 60)->nullable();
            $table->decimal('coverage', 5, 2)->nullable(); // null = the company default
            $table->decimal('annual_limit', 12, 2)->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'patient_id']);
            $table->index(['organization_id', 'insurance_company_id']);
        });

        Schema::create('insurance_claims', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('insurance_company_id')->constrained()->restrictOnDelete();
            $table->foreignId('patient_insurance_id')->constrained()->restrictOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('invoice_id')->constrained()->restrictOnDelete();
            $table->string('number', 30);
            $table->string('status', 15)->default('draft'); // draft, submitted, approved, rejected, cancelled
            $table->decimal('claimed_amount', 12, 2);
            $table->decimal('approved_amount', 12, 2)->nullable();
            $table->string('insurer_reference', 60)->nullable();
            $table->string('response_notes')->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('responded_at')->nullable();
            $table->string('cancel_reason')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'insurance_company_id', 'status'], 'insurance_claims_company_status_index');
            $table->index(['organization_id', 'invoice_id']);
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->foreignId('insurance_claim_id')->nullable()->after('cash_account_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('insurance_claim_id');
        });
        Schema::dropIfExists('insurance_claims');
        Schema::dropIfExists('patient_insurances');
        Schema::dropIfExists('insurance_companies');
    }
};
