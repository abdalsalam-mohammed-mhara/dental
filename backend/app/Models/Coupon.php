<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Coupon extends Model
{
    protected $fillable = ['code', 'type', 'value', 'max_uses', 'used_count', 'valid_from', 'valid_until', 'is_active'];

    protected function casts(): array
    {
        return [
            'value' => 'decimal:2',
            'valid_from' => 'datetime',
            'valid_until' => 'datetime',
            'is_active' => 'boolean',
        ];
    }

    public function isUsable(): bool
    {
        return $this->is_active
            && ($this->max_uses === null || $this->used_count < $this->max_uses)
            && ($this->valid_from === null || $this->valid_from->isPast())
            && ($this->valid_until === null || $this->valid_until->isFuture());
    }

    public function discountFor(float $price): float
    {
        $discount = $this->type === 'percent' ? $price * ((float) $this->value / 100) : (float) $this->value;

        return round(min($discount, $price), 2);
    }
}
