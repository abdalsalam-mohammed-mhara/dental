<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

/** Stock item. quantity and average_cost are maintained by InventoryService only. */
class InventoryItem extends Model
{
    use BelongsToOrganization;

    public const UNITS = ['piece', 'box', 'pack', 'bottle', 'tube', 'ml', 'g', 'kit'];

    protected $fillable = ['name', 'sku', 'category', 'unit', 'min_quantity', 'is_active', 'notes', 'is_medication', 'sell_price'];

    protected function casts(): array
    {
        return ['min_quantity' => 'decimal:2', 'quantity' => 'decimal:2', 'average_cost' => 'decimal:2', 'is_active' => 'boolean', 'is_medication' => 'boolean', 'sell_price' => 'decimal:2'];
    }
}
