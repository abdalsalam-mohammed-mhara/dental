<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TreatmentPlanItem extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['service_id', 'chart_entry_id', 'description', 'tooth', 'surfaces', 'phase', 'notes'];

    protected function casts(): array
    {
        return ['price' => 'decimal:2', 'discount' => 'decimal:2', 'completed_at' => 'datetime', 'phase' => 'integer'];
    }

    protected $appends = ['total'];

    public function getTotalAttribute(): string
    {
        return number_format(((int) round($this->price * 100) - (int) round($this->discount * 100)) / 100, 2, '.', '');
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(TreatmentPlan::class, 'treatment_plan_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class);
    }

    public function invoiceItem(): BelongsTo
    {
        return $this->belongsTo(InvoiceItem::class);
    }

    public function completer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by');
    }
}
