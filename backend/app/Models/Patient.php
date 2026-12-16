<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Patient extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = [
        'branch_id', 'file_number', 'first_name', 'last_name', 'gender', 'date_of_birth', 'phone',
        'email', 'national_id', 'blood_type', 'address', 'notes',
        'allergies', 'chronic_diseases', 'current_medications', 'medical_history', 'emergency_contact_name', 'emergency_contact_phone',
    ];

    /** Medical background: hidden everywhere unless a controller shows it to someone who may see it. */
    public const MEDICAL = ['allergies', 'chronic_diseases', 'current_medications', 'medical_history'];

    protected $hidden = self::MEDICAL;

    protected function casts(): array
    {
        return ['date_of_birth' => 'date'];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
