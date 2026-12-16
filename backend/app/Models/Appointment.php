<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Appointment extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const STATUSES = ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'];

    /** Statuses that free the time slot. */
    public const RELEASED = ['cancelled', 'no_show'];

    /** Allowed status transitions. */
    public const TRANSITIONS = [
        'scheduled' => ['confirmed', 'arrived', 'cancelled', 'no_show'],
        'confirmed' => ['arrived', 'cancelled', 'no_show', 'scheduled'],
        'arrived' => ['in_progress', 'completed', 'cancelled'],
        'in_progress' => ['completed'],
        'completed' => [],
        'cancelled' => [],
        'no_show' => [],
    ];

    protected $fillable = ['branch_id', 'patient_id', 'doctor_id', 'service_id', 'starts_at', 'ends_at', 'notes'];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'started_at' => 'datetime', 'finished_at' => 'datetime'];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function visitOrder(): HasOne
    {
        return $this->hasOne(VisitOrder::class)->where('status', '!=', 'cancelled');
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function invoice(): HasOne
    {
        return $this->hasOne(Invoice::class)->where('status', '!=', Invoice::STATUS_VOID);
    }

    /** Appointments that occupy time (not cancelled / no-show). */
    public function scopeActive(Builder $query): Builder
    {
        return $query->whereNotIn('status', self::RELEASED);
    }

    /** Half-open interval overlap: [start, end) intersects [s, e). */
    public function scopeOverlapping(Builder $query, $start, $end): Builder
    {
        return $query->where('starts_at', '<', $end)->where('ends_at', '>', $start);
    }

    public function canTransitionTo(string $status): bool
    {
        return in_array($status, self::TRANSITIONS[$this->status] ?? [], true);
    }
}
