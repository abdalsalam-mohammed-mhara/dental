<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Patient portal: a user of type "patient" is linked from patients.user_id (existing column).
 * Staff invite the patient; the patient sets their own password through a one-time link
 * (only its SHA-256 hash is stored), so no staff member ever knows it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_invites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portal_invites');
    }
};
