<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The rate and name are copied to the invoice: changing the setting later never changes an issued invoice. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->decimal('tax_rate', 5, 2)->nullable();
            $table->string('tax_name', 50)->nullable();
            $table->decimal('tax_services', 12, 2)->default(0); // the part of `tax` that comes from treatments
        });
    }

    public function down(): void
    {
        Schema::table('invoices', fn (Blueprint $table) => $table->dropColumn(['tax_rate', 'tax_name', 'tax_services']));
    }
};
