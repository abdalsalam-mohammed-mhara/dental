<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What a receipt pays for, when the desk splits the money: "service" (treatments) or
 * "product" (materials sold). NULL = the whole invoice, as before (reports then split it in
 * proportion to the invoice lines). Additive; down() drops the column.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->string('applies_to', 10)->nullable()->after('method');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn('applies_to');
        });
    }
};
