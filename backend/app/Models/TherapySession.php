<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One performed session. Scoped through its course (no organization column). */
class TherapySession extends Model
{
    protected $fillable = ['performed_at', 'pain_before', 'pain_after', 'details', 'notes'];

    protected function casts(): array
    {
        return ['performed_at' => 'datetime', 'voided_at' => 'datetime', 'details' => 'array'];
    }

    public function performer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'performed_by');
    }
}
