<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('patient_attachments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('category', 20);
            $table->string('title', 150)->nullable();
            $table->string('tooth_number', 10)->nullable();
            $table->date('taken_on')->nullable();
            $table->string('path');              // private disk, random name
            $table->string('original_name');
            $table->string('mime', 60);
            $table->unsignedInteger('size');
            $table->timestamps();
            $table->softDeletes();
            $table->index(['organization_id', 'patient_id', 'category'], 'attachments_patient_index');
        });

        Schema::create('consent_templates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('title', 150);
            $table->text('body');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // The signed text is a copy: editing the template later never changes a signed form.
        Schema::create('patient_consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('consent_template_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('collected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('number', 30);
            $table->string('title', 150);
            $table->text('body');
            $table->string('procedure', 150)->nullable();
            $table->string('signer_name', 120);
            $table->string('signer_relation', 20)->default('self'); // self | guardian
            $table->string('signature_path');
            $table->string('content_hash', 64);
            $table->string('status', 12)->default('signed');        // signed | revoked
            $table->timestamp('signed_at');
            $table->timestamp('revoked_at')->nullable();
            $table->string('revoke_reason')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'patient_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('patient_consents');
        Schema::dropIfExists('consent_templates');
        Schema::dropIfExists('patient_attachments');
    }
};
