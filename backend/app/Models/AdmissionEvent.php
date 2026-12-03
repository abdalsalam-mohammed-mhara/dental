<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Admit / transfer / discharge entry of a stay (bed history). */
class AdmissionEvent extends Model
{
    protected $fillable = ['type', 'from_bed_id', 'to_bed_id', 'note', 'occurred_at', 'user_id'];

    protected function casts(): array
    {
        return ['occurred_at' => 'datetime'];
    }

    public function fromBed(): BelongsTo
    {
        return $this->belongsTo(Bed::class, 'from_bed_id');
    }

    public function toBed(): BelongsTo
    {
        return $this->belongsTo(Bed::class, 'to_bed_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
