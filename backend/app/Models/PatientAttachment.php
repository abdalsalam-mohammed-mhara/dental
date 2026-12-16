<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/** A file of the patient (shared by all branches, like the file itself). The bytes live on the private disk. */
class PatientAttachment extends Model
{
    use BelongsToOrganization, SoftDeletes;

    /** Administrative papers (ID, insurance card). Every other category is clinical. */
    public const ADMINISTRATIVE = 'document';

    public const CATEGORIES = ['xray', 'photo_before', 'photo_after', 'photo', 'report', self::ADMINISTRATIVE];

    protected $fillable = ['patient_id', 'category', 'title', 'tooth_number', 'taken_on'];

    protected $hidden = ['path', 'organization_id', 'deleted_at'];

    protected function casts(): array
    {
        return ['taken_on' => 'date:Y-m-d'];
    }

    public function isClinical(): bool
    {
        return $this->category !== self::ADMINISTRATIVE;
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }
}
