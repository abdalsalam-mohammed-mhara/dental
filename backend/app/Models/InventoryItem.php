<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

/**
 * Stock item of ONE branch. quantity, average_cost, purchase_price (last purchase) and expires_on
 * (nearest known expiry) are maintained by InventoryService only.
 * is_product: a retail product sold to patients (sell_price), billed apart from services.
 */
class InventoryItem extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const UNITS = ['piece', 'box', 'pack', 'bottle', 'tube', 'ml', 'g', 'kit'];

    protected $fillable = ['name', 'sku', 'barcode', 'category', 'brand', 'unit', 'min_quantity', 'is_active', 'notes', 'is_medication', 'is_product', 'sell_price', 'expires_on'];

    protected function casts(): array
    {
        return ['min_quantity' => 'decimal:2', 'quantity' => 'decimal:2', 'average_cost' => 'decimal:2', 'is_active' => 'boolean', 'is_medication' => 'boolean', 'is_product' => 'boolean', 'sell_price' => 'decimal:2', 'purchase_price' => 'decimal:2', 'expires_on' => 'date:Y-m-d'];
    }
}
