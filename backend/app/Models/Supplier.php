<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class Supplier extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['name', 'contact_person', 'phone', 'email', 'address', 'supplies', 'notes', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }
}
