<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AppointmentReminder extends Model
{
    use BelongsToOrganization;

    public const CHANNELS = ['whatsapp', 'sms', 'email'];

    protected $fillable = ['appointment_id', 'channel', 'hours_before', 'appointment_at', 'status', 'attempts', 'error', 'sent_at'];

    protected function casts(): array
    {
        return ['appointment_at' => 'datetime', 'sent_at' => 'datetime'];
    }

    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }
}
