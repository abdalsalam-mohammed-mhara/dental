<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One row per distinct problem, with a counter.
        Schema::create('error_reports', function (Blueprint $table) {
            $table->id();
            $table->string('fingerprint', 64)->unique();
            $table->string('source', 10); // server | browser
            $table->string('type', 150);
            $table->string('message', 500);
            $table->string('location', 300)->nullable();
            $table->string('path', 200)->nullable();
            $table->unsignedInteger('occurrences')->default(1);
            $table->foreignId('organization_id')->nullable()->constrained()->nullOnDelete(); // the last one affected
            $table->timestamp('last_seen_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['resolved_at', 'last_seen_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('error_reports');
    }
};
