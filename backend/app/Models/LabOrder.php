<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A lab request for one patient. Number, status and timestamps are set by LabService. */
class LabOrder extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const STATUSES = ['ordered', 'collected', 'completed', 'cancelled'];

    public const FLAGS = ['normal', 'low', 'high', 'abnormal', 'critical'];

    protected $fillable = ['branch_id', 'patient_id', 'doctor_id', 'priority', 'clinical_notes'];

    protected function casts(): array
    {
        return ['ordered_at' => 'datetime', 'collected_at' => 'datetime', 'completed_at' => 'datetime', 'cancelled_at' => 'datetime'];
    }

    public function items(): HasMany
    {
        return $this->hasMany(LabOrderItem::class)->orderBy('id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function completer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    public function isOpen(): bool
    {
        return in_array($this->status, ['ordered', 'collected'], true);
    }
}
