<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One test of a lab order. Reached through its order only (the order carries the tenant scope). */
class LabOrderItem extends Model
{
    protected $fillable = ['lab_test_id', 'name', 'unit', 'reference_range', 'price'];

    protected function casts(): array
    {
        return ['price' => 'decimal:2', 'resulted_at' => 'datetime', 'history' => 'array'];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(LabOrder::class, 'lab_order_id');
    }

    public function resulter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'resulted_by');
    }
}
