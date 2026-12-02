<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TreatmentPlan extends Model
{
    use BelongsToOrganization;

    public const STATUSES = ['draft', 'accepted', 'in_progress', 'completed', 'cancelled'];

    /** Statuses in which work can still be done on the plan. */
    public const OPEN = ['accepted', 'in_progress'];

    // Status and dates are set by DentalService only.
    protected $fillable = ['patient_id', 'doctor_id', 'title', 'notes'];

    protected function casts(): array
    {
        return ['accepted_at' => 'datetime', 'completed_at' => 'datetime', 'cancelled_at' => 'datetime'];
    }

    public function items(): HasMany
    {
        return $this->hasMany(TreatmentPlanItem::class)->orderBy('phase')->orderBy('id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }
}
