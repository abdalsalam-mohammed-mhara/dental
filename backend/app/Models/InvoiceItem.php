<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Always accessed through its (tenant-scoped) invoice. */
class InvoiceItem extends Model
{
    public const KIND_SERVICE = 'service';

    public const KIND_PRODUCT = 'product';

    protected $fillable = ['kind', 'service_id', 'inventory_item_id', 'description', 'quantity', 'unit_price', 'unit_cost', 'discount', 'total', 'tooth_number', 'commission_rate'];

    protected function casts(): array
    {
        return ['quantity' => 'decimal:2', 'unit_price' => 'decimal:2', 'discount' => 'decimal:2', 'total' => 'decimal:2', 'commission_rate' => 'decimal:2', 'unit_cost' => 'decimal:2'];
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
