<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Permission extends Model
{
    protected $fillable = ['code', 'scope', 'module_code', 'name_ar', 'name_en'];
}
