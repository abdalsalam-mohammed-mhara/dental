<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

/** Catalog of billable treatments/services with default price and duration. */
class Service extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = ['code', 'name', 'category', 'price', 'duration_minutes', 'is_active'];

    protected function casts(): array
    {
        return ['price' => 'decimal:2', 'is_active' => 'boolean'];
    }
}
