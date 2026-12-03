<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Session-based care and inpatient stays. New tables only, so no backup step.
 *
 * Therapy courses (modules: physiotherapy, aesthetics — `kind` says which):
 * - therapy_courses: a plan or package of N sessions for one patient, with an agreed package price
 *   billed once. Physio stores diagnosis/goals; aesthetics stores the treated area.
 * - therapy_sessions: each session performed. Never deleted: a wrong entry is voided with a reason.
 *
 * Inpatient (module: inpatient):
 * - wards (with a daily bed rate) and beds.
 * - admissions: one stay of one patient; the current bed is on the admission and every move is
 *   kept in admission_events (admit, transfer, discharge) so bed history is never lost.
 * - nursing_notes: vitals and notes, append-only.
 * - A bed holds at most one active admission (enforced in the service under a row lock).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('therapy_courses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->string('kind', 15); // physio, aesthetic
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('therapist_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            $table->string('number', 30);
            $table->string('title', 150);
            $table->string('area', 120)->nullable();          // treated body area / region
            $table->text('diagnosis')->nullable();
            $table->text('goals')->nullable();
            $table->unsignedSmallInteger('total_sessions');
            $table->decimal('price', 12, 2)->default(0);       // package price for all sessions
            $table->string('status', 15)->default('active');   // active, completed, cancelled
            $table->date('starts_on')->nullable();
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->string('cancel_reason')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'kind', 'status']);
            $table->index(['organization_id', 'patient_id']);
            $table->index(['organization_id', 'therapist_id']);
        });

        Schema::create('therapy_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('therapy_course_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('session_no');
            $table->dateTime('performed_at');
            $table->foreignId('performed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedTinyInteger('pain_before')->nullable(); // 0–10 (physio)
            $table->unsignedTinyInteger('pain_after')->nullable();
            $table->json('details')->nullable(); // techniques / product, units, settings…
            $table->text('notes')->nullable();
            $table->string('status', 10)->default('done'); // done, void
            $table->string('void_reason')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['therapy_course_id', 'status']);
        });

        Schema::create('wards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 100);
            $table->string('type', 30)->nullable(); // general, icu, maternity, pediatric…
            $table->decimal('daily_rate', 12, 2)->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['organization_id', 'is_active']);
        });

        Schema::create('beds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ward_id')->constrained()->cascadeOnDelete();
            $table->string('code', 30);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['ward_id', 'code']);
        });

        Schema::create('admissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained()->restrictOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('bed_id')->nullable()->constrained()->nullOnDelete();
            $table->string('number', 30);
            $table->string('status', 15)->default('admitted'); // admitted, discharged, cancelled
            $table->dateTime('admitted_at');
            $table->dateTime('discharged_at')->nullable();
            $table->text('reason')->nullable();
            $table->text('diagnosis')->nullable();
            $table->text('discharge_summary')->nullable();
            $table->string('discharge_type', 20)->nullable(); // home, transfer, against_advice, deceased
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'patient_id']);
        });

        Schema::create('admission_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('admission_id')->constrained()->cascadeOnDelete();
            $table->string('type', 15); // admit, transfer, discharge
            $table->foreignId('from_bed_id')->nullable()->constrained('beds')->nullOnDelete();
            $table->foreignId('to_bed_id')->nullable()->constrained('beds')->nullOnDelete();
            $table->string('note')->nullable();
            $table->dateTime('occurred_at');
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('nursing_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('admission_id')->constrained()->cascadeOnDelete();
            $table->dateTime('recorded_at');
            $table->decimal('temperature', 4, 1)->nullable();
            $table->unsignedSmallInteger('pulse')->nullable();
            $table->unsignedSmallInteger('bp_systolic')->nullable();
            $table->unsignedSmallInteger('bp_diastolic')->nullable();
            $table->unsignedSmallInteger('resp_rate')->nullable();
            $table->unsignedTinyInteger('spo2')->nullable();
            $table->text('note')->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('nursing_notes');
        Schema::dropIfExists('admission_events');
        Schema::dropIfExists('admissions');
        Schema::dropIfExists('beds');
        Schema::dropIfExists('wards');
        Schema::dropIfExists('therapy_sessions');
        Schema::dropIfExists('therapy_courses');
    }
};
