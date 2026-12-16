<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Platform-wide (not tenant data): technical problems only, never patient details. */
class ErrorReport extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['fingerprint'];

    protected function casts(): array
    {
        return ['last_seen_at' => 'datetime', 'resolved_at' => 'datetime'];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }
}
