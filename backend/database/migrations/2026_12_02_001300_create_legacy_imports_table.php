<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One row per imported legacy document (e.g. a Firestore doc) → the record it became.
 * Makes imports idempotent: re-running an export skips what is already in.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('legacy_imports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('source', 30);       // firebase
            $table->string('source_type', 30);  // patient, service, material, invoice, payment, expense, appointment
            $table->string('source_id', 191);   // "<branchId>/<docId>"
            $table->string('target_type', 60);
            $table->unsignedBigInteger('target_id');
            $table->timestamp('created_at')->nullable();
            $table->unique(['organization_id', 'source', 'source_type', 'source_id'], 'legacy_imports_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('legacy_imports');
    }
};
