<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InvoiceDoctorTransfer extends Model
{
    use BelongsToOrganization;

    protected $guarded = ['id', 'organization_id'];

    public function from(): BelongsTo
    {
        return $this->belongsTo(User::class, 'from_doctor_id');
    }

    public function to(): BelongsTo
    {
        return $this->belongsTo(User::class, 'to_doctor_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
