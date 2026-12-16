<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VisitOrderItem extends Model
{
    protected $fillable = ['kind', 'service_id', 'inventory_item_id', 'description', 'teeth', 'quantity', 'unit_price'];

    protected function casts(): array
    {
        return ['teeth' => 'array', 'quantity' => 'decimal:2', 'unit_price' => 'decimal:2'];
    }
}
