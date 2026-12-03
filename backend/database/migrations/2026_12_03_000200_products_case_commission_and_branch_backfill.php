<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * 1. Doctor share per CASE: invoices.commission_rate (35–70 %, steps of 5) replaces the doctor /
 *    service default rates for new invoices. Old columns stay (history, old invoices keep their
 *    frozen line rates).
 * 2. Retail products sold at the clinic: inventory items can be products with a barcode, brand,
 *    purchase price, sell price and expiry. Invoice lines can be products (kind = product) and keep
 *    the unit cost at sale, so product revenue/profit is reported apart from services and never
 *    pays a doctor share.
 * 3. One branch at a time: stock is per branch (inventory_items / stock_movements.branch_id).
 *    Branch-owned rows that had no branch are given the organization's main branch, so nothing
 *    disappears when the app always works inside one branch.
 *
 * Additive only (new nullable columns + backfill of NULL branch ids). down() removes the columns
 * and restores the old SKU index; the branch backfill is not reverted (it only filled NULLs).
 */
return new class extends Migration
{
    /** Tables whose rows belong to one branch. */
    protected array $branchTables = [
        'appointments', 'invoices', 'payments', 'expenses', 'lab_orders', 'prescriptions',
        'therapy_courses', 'admissions', 'insurance_claims', 'patients',
    ];

    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->decimal('commission_rate', 5, 2)->nullable()->after('doctor_id');
        });

        Schema::table('invoice_items', function (Blueprint $table) {
            $table->string('kind', 10)->default('service')->after('invoice_id'); // service | product
            $table->foreignId('inventory_item_id')->nullable()->after('service_id')->constrained()->nullOnDelete();
            $table->decimal('unit_cost', 12, 2)->nullable()->after('unit_price'); // product cost at sale
        });

        Schema::table('inventory_items', function (Blueprint $table) {
            $table->foreignId('branch_id')->nullable()->after('organization_id')->constrained()->nullOnDelete();
            $table->boolean('is_product')->default(false)->after('is_active');
            $table->string('barcode', 60)->nullable()->after('sku');
            $table->string('brand', 80)->nullable()->after('category');
            $table->decimal('purchase_price', 12, 2)->nullable()->after('average_cost'); // last purchase price
            $table->date('expires_on')->nullable()->after('purchase_price');
        });
        Schema::table('inventory_items', function (Blueprint $table) {
            $table->dropUnique(['organization_id', 'sku']);
            $table->unique(['organization_id', 'branch_id', 'sku']);
            $table->index(['organization_id', 'branch_id', 'is_product']);
        });

        Schema::table('stock_movements', function (Blueprint $table) {
            $table->foreignId('branch_id')->nullable()->after('organization_id')->constrained()->nullOnDelete();
            $table->foreignId('invoice_id')->nullable()->after('patient_id')->constrained()->nullOnDelete();
            $table->index(['organization_id', 'branch_id', 'moved_at']);
        });

        // Backfill: NULL branch -> the organization's main branch.
        $main = DB::table('branches')->where('is_main', true)->whereNull('deleted_at')->pluck('id', 'organization_id');
        foreach ([...$this->branchTables, 'inventory_items'] as $table) {
            foreach ($main as $orgId => $branchId) {
                DB::table($table)->where('organization_id', $orgId)->whereNull('branch_id')->update(['branch_id' => $branchId]);
            }
        }
        DB::table('inventory_items')->orderBy('id')->select(['id', 'branch_id'])->each(function ($item) {
            DB::table('stock_movements')->where('inventory_item_id', $item->id)->whereNull('branch_id')->update(['branch_id' => $item->branch_id]);
        });
        // Last purchase price from the latest purchase.
        DB::table('stock_movements')->where('type', 'purchase')->whereNotNull('unit_cost')->orderBy('moved_at')->orderBy('id')
            ->each(fn ($m) => DB::table('inventory_items')->where('id', $m->inventory_item_id)->update(['purchase_price' => $m->unit_cost]));
    }

    public function down(): void
    {
        Schema::table('stock_movements', function (Blueprint $table) {
            $table->dropIndex(['organization_id', 'branch_id', 'moved_at']);
            $table->dropConstrainedForeignId('invoice_id');
            $table->dropConstrainedForeignId('branch_id');
        });
        Schema::table('inventory_items', function (Blueprint $table) {
            $table->dropIndex(['organization_id', 'branch_id', 'is_product']);
            $table->dropUnique(['organization_id', 'branch_id', 'sku']);
            $table->unique(['organization_id', 'sku']);
        });
        Schema::table('inventory_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('branch_id');
            $table->dropColumn(['is_product', 'barcode', 'brand', 'purchase_price', 'expires_on']);
        });
        Schema::table('invoice_items', function (Blueprint $table) {
            $table->dropConstrainedForeignId('inventory_item_id');
            $table->dropColumn(['kind', 'unit_cost']);
        });
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropColumn('commission_rate');
        });
    }
};
