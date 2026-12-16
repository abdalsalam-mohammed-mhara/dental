<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A signed consent form. Written once by ConsentService; only its revocation is recorded later. */
class PatientConsent extends Model
{
    use BelongsToOrganization;

    protected $guarded = ['id', 'organization_id'];

    protected $hidden = ['signature_path', 'content_hash', 'ip_address', 'user_agent', 'organization_id'];

    protected function casts(): array
    {
        return ['signed_at' => 'datetime', 'revoked_at' => 'datetime'];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function collector(): BelongsTo
    {
        return $this->belongsTo(User::class, 'collected_by');
    }
}
