<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->string('source', 10)->default('staff'); // staff | portal
        });

        // One row per message: the unique key is what guarantees a patient is never reminded twice.
        Schema::create('appointment_reminders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('appointment_id')->constrained()->cascadeOnDelete();
            $table->string('channel', 10);               // whatsapp | sms | email
            $table->unsignedSmallInteger('hours_before');
            $table->dateTime('appointment_at');          // moving the appointment allows a new reminder
            $table->string('status', 10);                // sending | sent | failed
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->string('error')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
            $table->unique(['appointment_id', 'channel', 'hours_before', 'appointment_at'], 'reminders_once_unique');
            $table->index(['organization_id', 'created_at']);
        });

        Schema::create('waitlist_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('branch_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained('users')->nullOnDelete();   // null = any doctor
            $table->foreignId('service_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('appointment_id')->nullable()->constrained()->nullOnDelete();     // once booked
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->date('from_date')->nullable();
            $table->date('to_date')->nullable();
            $table->string('period', 10)->default('any');      // any | morning | evening
            $table->boolean('is_urgent')->default(false);
            $table->string('status', 10)->default('waiting');  // waiting | booked | cancelled
            $table->string('notes', 500)->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('waitlist_entries');
        Schema::dropIfExists('appointment_reminders');
        Schema::table('appointments', fn (Blueprint $table) => $table->dropColumn('source'));
    }
};
