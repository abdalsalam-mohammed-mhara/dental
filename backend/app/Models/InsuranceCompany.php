<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** An insurer the organization bills. */
class InsuranceCompany extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['name', 'code', 'contact_name', 'phone', 'email', 'default_coverage', 'payment_terms_days', 'notes', 'is_active'];

    protected function casts(): array
    {
        return ['default_coverage' => 'decimal:2', 'is_active' => 'boolean', 'payment_terms_days' => 'integer'];
    }

    public function policies(): HasMany
    {
        return $this->hasMany(PatientInsurance::class);
    }

    public function claims(): HasMany
    {
        return $this->hasMany(InsuranceClaim::class);
    }
}
