<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\PatientRecordShare;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The patient's choice of who sees his whole medical file (see ClinicalAccess):
 * all | separate | selected (+ the chosen doctors). Set by the patient in his app, or by the desk
 * on his behalf (patients.update). Only doctors who treated him can be chosen.
 */
class RecordSharingService
{
    public const MODES = ['all', 'separate', 'selected'];

    public function __construct(protected ClinicalAccess $access, protected AuditLogger $audit) {}

    public function show(Patient $patient): array
    {
        $doctors = $this->access->treatingDoctors($patient);
        $shared = PatientRecordShare::where('patient_id', $patient->id)->pluck('doctor_id')->all();

        return [
            'mode' => $patient->record_sharing ?? 'all',
            'doctor_ids' => array_values(array_map('intval', $shared)),
            'doctors' => $doctors->map(fn (User $d) => ['id' => $d->id, 'name' => $d->name, 'shared' => in_array($d->id, $shared)])->values(),
        ];
    }

    public function update(Patient $patient, string $mode, array $doctorIds, ?User $actor): array
    {
        $allowed = $this->access->treatingDoctors($patient)->pluck('id')->all();
        $doctorIds = array_values(array_unique(array_map('intval', $doctorIds)));
        if ($mode === 'selected') {
            if (! $doctorIds) {
                throw ValidationException::withMessages(['doctor_ids' => 'اختر طبيباً واحداً على الأقل يرى الملف كاملاً.']);
            }
            if (array_diff($doctorIds, $allowed)) {
                throw ValidationException::withMessages(['doctor_ids' => 'يمكن اختيار الأطباء الذين عالجوا المريض فقط.']);
            }
        }

        DB::transaction(function () use ($patient, $mode, $doctorIds) {
            $before = $patient->record_sharing;
            $patient->forceFill(['record_sharing' => $mode])->save();
            PatientRecordShare::where('patient_id', $patient->id)->delete();
            if ($mode === 'selected') {
                foreach ($doctorIds as $id) {
                    PatientRecordShare::create(['patient_id' => $patient->id, 'doctor_id' => $id]);
                }
            }
            $this->audit->log('patient.record_sharing', $patient, $patient->file_number, ['mode' => $before], ['mode' => $mode, 'doctor_ids' => $doctorIds]);
        });

        return $this->show($patient->refresh());
    }
}
