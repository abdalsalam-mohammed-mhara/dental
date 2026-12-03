<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/** A patient's policy card with one insurer. */
class PatientInsurance extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['patient_id', 'insurance_company_id', 'member_number', 'policy_number', 'coverage', 'annual_limit', 'valid_from', 'valid_to', 'is_active', 'notes'];

    protected function casts(): array
    {
        return ['coverage' => 'decimal:2', 'annual_limit' => 'decimal:2', 'valid_from' => 'date:Y-m-d', 'valid_to' => 'date:Y-m-d', 'is_active' => 'boolean'];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(InsuranceCompany::class, 'insurance_company_id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    /** Coverage percent that applies: the policy's own, else the insurer's default. */
    public function effectiveCoverage(): string
    {
        return $this->coverage ?? $this->company->default_coverage;
    }

    public function isValidOn(Carbon $day): bool
    {
        return $this->is_active
            && (! $this->valid_from || $this->valid_from->lte($day))
            && (! $this->valid_to || $this->valid_to->gte($day->copy()->startOfDay()));
    }
}
