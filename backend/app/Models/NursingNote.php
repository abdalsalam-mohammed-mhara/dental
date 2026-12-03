<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Vitals and a note recorded during a stay. Append-only. */
class NursingNote extends Model
{
    protected $fillable = ['recorded_at', 'temperature', 'pulse', 'bp_systolic', 'bp_diastolic', 'resp_rate', 'spo2', 'note'];

    protected function casts(): array
    {
        return ['recorded_at' => 'datetime', 'temperature' => 'decimal:1'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
