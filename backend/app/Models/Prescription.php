<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A doctor's prescription. Number and status are set by PharmacyService. */
class Prescription extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const STATUSES = ['active', 'partial', 'dispensed', 'cancelled'];

    protected $fillable = ['branch_id', 'patient_id', 'doctor_id', 'notes'];

    protected function casts(): array
    {
        return ['prescribed_at' => 'datetime', 'cancelled_at' => 'datetime'];
    }

    public function items(): HasMany
    {
        return $this->hasMany(PrescriptionItem::class)->orderBy('id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    /** Stock movements of type "dispense" made for this prescription. */
    public function dispenses(): HasMany
    {
        return $this->hasMany(StockMovement::class)->orderBy('moved_at')->orderBy('id');
    }
}
