<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A claim to an insurer for one invoice. Number, status and amounts are set by InsuranceService. */
class InsuranceClaim extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'cancelled'];

    /** Claims that still hold the invoice (only one per invoice at a time). */
    public const ACTIVE = ['draft', 'submitted', 'approved'];

    protected $fillable = ['notes'];

    protected function casts(): array
    {
        return [
            'claimed_amount' => 'decimal:2', 'approved_amount' => 'decimal:2',
            'submitted_at' => 'datetime', 'responded_at' => 'datetime', 'cancelled_at' => 'datetime',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(InsuranceCompany::class, 'insurance_company_id');
    }

    public function policy(): BelongsTo
    {
        return $this->belongsTo(PatientInsurance::class, 'patient_insurance_id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** The insurer's receipts (void ones included, for the history). */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class)->orderBy('paid_at')->orderBy('id');
    }
}
