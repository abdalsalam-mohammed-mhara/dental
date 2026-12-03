<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** One inpatient stay. Number, status, bed and dates are set by InpatientService. */
class Admission extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    protected $fillable = ['branch_id', 'patient_id', 'doctor_id', 'reason', 'diagnosis'];

    protected function casts(): array
    {
        return ['admitted_at' => 'datetime', 'discharged_at' => 'datetime'];
    }

    public function events(): HasMany
    {
        return $this->hasMany(AdmissionEvent::class)->orderBy('occurred_at')->orderBy('id');
    }

    public function notes(): HasMany
    {
        return $this->hasMany(NursingNote::class)->orderByDesc('recorded_at')->orderByDesc('id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function bed(): BelongsTo
    {
        return $this->belongsTo(Bed::class);
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
