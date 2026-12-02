<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Module extends Model
{
    protected $fillable = ['code', 'name_ar', 'name_en', 'category', 'is_core', 'sort_order'];

    protected function casts(): array
    {
        return ['is_core' => 'boolean'];
    }
}
