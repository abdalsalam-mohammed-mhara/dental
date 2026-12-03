<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

/** A test in the organization's lab catalog. Deactivated, never deleted (orders keep their copy). */
class LabTest extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['code', 'name', 'category', 'sample_type', 'unit', 'reference_range', 'price', 'is_active'];

    protected function casts(): array
    {
        return ['price' => 'decimal:2', 'is_active' => 'boolean'];
    }
}
