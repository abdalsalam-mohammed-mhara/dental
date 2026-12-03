<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Finance (cash/bank accounts, movements, expenses) and inventory (suppliers, items, stock).
 * Additive only: new tables plus one nullable column on payments, so existing rows are untouched.
 *
 * Money and stock rules:
 * - Nothing financial is deleted. Expenses and account movements are voided with a reason.
 * - An account balance is never stored: it is computed from the opening balance and the valid
 *   receipts, expenses and movements of that account.
 * - Stock movements are immutable. inventory_items.quantity and average_cost are caches,
 *   updated in the same transaction (row lock) as the movement that changes them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cash_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 100);
            $table->string('type', 10)->default('cash'); // cash, bank
            $table->string('bank_name', 100)->nullable();
            $table->string('account_number', 60)->nullable();
            $table->decimal('opening_balance', 14, 2)->default(0);
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'is_active']);
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->foreignId('cash_account_id')->nullable()->after('method')->constrained()->nullOnDelete();
        });

        Schema::create('suppliers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 150);
            $table->string('contact_person', 100)->nullable();
            $table->string('phone', 30)->nullable();
            $table->string('email', 150)->nullable();
            $table->string('address')->nullable();
            $table->string('supplies', 255)->nullable(); // what they supply (materials, equipment...)
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['organization_id', 'is_active', 'name']);
        });

        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->string('number', 30);
            $table->date('spent_on');
            $table->string('category', 60);
            $table->string('description');
            $table->decimal('amount', 12, 2);
            $table->string('method', 20)->default('cash'); // cash, card, bank_transfer, cheque, other
            $table->foreignId('cash_account_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('supplier_id')->nullable()->constrained()->nullOnDelete();
            $table->string('reference', 100)->nullable();
            $table->text('notes')->nullable();
            $table->string('status', 10)->default('valid'); // valid, void
            $table->string('void_reason')->nullable();
            $table->dateTime('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'spent_on']);
            $table->index(['organization_id', 'category']);
        });

        // Deposits, withdrawals and transfers between accounts (a transfer is two rows sharing transfer_id).
        Schema::create('cash_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('cash_account_id')->constrained()->restrictOnDelete();
            $table->string('type', 20); // deposit, withdrawal, transfer_in, transfer_out
            $table->decimal('amount', 12, 2);
            $table->date('moved_on');
            $table->string('description');
            $table->string('reference', 100)->nullable();
            $table->uuid('transfer_id')->nullable();
            $table->string('status', 10)->default('valid');
            $table->string('void_reason')->nullable();
            $table->dateTime('voided_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['organization_id', 'cash_account_id', 'moved_on']);
            $table->index('transfer_id');
        });

        Schema::create('inventory_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 150);
            $table->string('sku', 50)->nullable();
            $table->string('category', 60)->nullable();
            $table->string('unit', 20)->default('piece');
            $table->decimal('min_quantity', 12, 2)->default(0);
            $table->decimal('quantity', 12, 2)->default(0);
            $table->decimal('average_cost', 12, 2)->default(0);
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'sku']);
            $table->index(['organization_id', 'is_active', 'name']);
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('inventory_item_id')->constrained()->restrictOnDelete();
            $table->string('type', 20); // purchase, usage, adjustment, return, waste
            $table->decimal('quantity', 12, 2); // signed: + in, - out
            $table->decimal('unit_cost', 12, 2)->nullable();
            $table->decimal('balance_after', 12, 2);
            $table->foreignId('supplier_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('expense_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->nullable()->constrained()->nullOnDelete();
            $table->date('expires_on')->nullable();
            $table->string('reference', 100)->nullable();
            $table->text('notes')->nullable();
            $table->dateTime('moved_at');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['organization_id', 'inventory_item_id', 'moved_at']);
            $table->index(['organization_id', 'type', 'moved_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_movements');
        Schema::dropIfExists('inventory_items');
        Schema::dropIfExists('cash_movements');
        Schema::dropIfExists('expenses');
        Schema::dropIfExists('suppliers');
        Schema::table('payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('cash_account_id');
        });
        Schema::dropIfExists('cash_accounts');
    }
};
