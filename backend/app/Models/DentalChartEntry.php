<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One finding on one tooth. Never edited or deleted: resolved or voided instead. */
class DentalChartEntry extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['patient_id', 'tooth', 'surfaces', 'condition', 'notes', 'recorded_at'];

    protected function casts(): array
    {
        return ['recorded_at' => 'datetime', 'resolved_at' => 'datetime', 'voided_at' => 'datetime'];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
