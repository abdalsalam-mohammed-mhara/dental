<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Patient;
use App\Models\User;

/**
 * Who opened a patient's file, and when. Opening the same file again within a few minutes is the
 * same visit to the file, so it is not written twice.
 */
class RecordAccessLog
{
    public const FILE = 'patient.viewed';

    public const CLINICAL = 'patient.record_viewed';

    protected const SAME_VISIT_MINUTES = 15;

    public function __construct(protected AuditLogger $audit) {}

    public function record(User $user, Patient $patient, string $action): void
    {
        $recent = AuditLog::where('auditable_type', $patient->getMorphClass())->where('auditable_id', $patient->id)
            ->where('user_id', $user->id)->where('action', $action)
            ->where('created_at', '>=', now()->subMinutes(self::SAME_VISIT_MINUTES))->exists();
        if (! $recent) {
            $this->audit->log($action, $patient, $patient->file_number);
        }
    }
}
