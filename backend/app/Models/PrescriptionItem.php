<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One drug line. Scoped through its prescription (no organization column). */
class PrescriptionItem extends Model
{
    protected $fillable = ['inventory_item_id', 'drug_name', 'dose', 'frequency', 'duration', 'route', 'quantity', 'instructions'];

    protected function casts(): array
    {
        return ['quantity' => 'decimal:2', 'dispensed_quantity' => 'decimal:2'];
    }

    public function stockItem(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'inventory_item_id');
    }
}
