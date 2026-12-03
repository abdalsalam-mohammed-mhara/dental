<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A physiotherapy plan or an aesthetic package of N sessions (kind = physio | aesthetic). */
class TherapyCourse extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const KINDS = ['physio' => 'physiotherapy', 'aesthetic' => 'aesthetics'];

    protected $fillable = ['branch_id', 'patient_id', 'therapist_id', 'service_id', 'title', 'area', 'diagnosis', 'goals', 'total_sessions', 'price', 'starts_on'];

    protected function casts(): array
    {
        return ['price' => 'decimal:2', 'starts_on' => 'date:Y-m-d', 'closed_at' => 'datetime', 'total_sessions' => 'integer'];
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(TherapySession::class)->orderBy('session_no')->orderBy('id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function therapist(): BelongsTo
    {
        return $this->belongsTo(User::class, 'therapist_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class);
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
