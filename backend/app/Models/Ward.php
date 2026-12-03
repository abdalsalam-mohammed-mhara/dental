<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A hospital ward with its daily bed rate. */
class Ward extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['branch_id', 'name', 'type', 'daily_rate', 'is_active'];

    protected function casts(): array
    {
        return ['daily_rate' => 'decimal:2', 'is_active' => 'boolean'];
    }

    public function beds(): HasMany
    {
        return $this->hasMany(Bed::class)->orderBy('code');
    }
}
