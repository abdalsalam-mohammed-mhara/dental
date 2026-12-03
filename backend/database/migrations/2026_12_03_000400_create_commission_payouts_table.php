<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What was paid to a doctor of his commission, invoice by invoice. Each payout is one expense
 * (category "عمولات الأطباء"): voiding that expense cancels the payout lines with it.
 * `month` is the invoice's month (Y-m, clinic time), so late invoices are paid in their own month.
 * Additive; down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('commission_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('doctor_id')->constrained('users');
            $table->foreignId('invoice_id')->constrained();
            $table->foreignId('expense_id')->constrained();
            $table->string('month', 7);
            $table->decimal('amount', 12, 2);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['organization_id', 'doctor_id', 'month']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('commission_payouts');
    }
};
