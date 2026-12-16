<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

/** A doctor the patient chose to see his whole medical file (record_sharing = selected). */
class PatientRecordShare extends Model
{
    use BelongsToOrganization;

    protected $guarded = ['id', 'organization_id'];
}
