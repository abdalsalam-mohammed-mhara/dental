<?php

namespace App\Services;

use App\Models\Admission;
use App\Models\Appointment;
use App\Models\DentalChartEntry;
use App\Models\LabOrder;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\TherapyCourse;
use App\Models\TreatmentPlan;
use App\Models\User;

/**
 * Who may open a patient's clinical record (chart, treatment plans).
 *
 * - medical_records.view_all: any patient of the organization.
 * - medical_records.view_own: only patients the user treats, meaning the user has an
 *   appointment with them, is the doctor on one of their plans, lab orders, prescriptions, stays or therapy courses, or wrote a chart entry.
 * - Writing also needs medical_records.write and the module permission.
 *
 * Administrative staff (reception, accounting) never see findings; they bill completed
 * procedures through the invoice screen, which shows only service, tooth and price.
 */
class ClinicalAccess
{
    public function canView(User $user, Patient $patient): bool
    {
        if ($user->hasPermission('medical_records.view_all')) {
            return true;
        }
        if (! $user->hasPermission('medical_records.view_own')) {
            return false;
        }

        return Appointment::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || TreatmentPlan::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || DentalChartEntry::where('patient_id', $patient->id)->where('recorded_by', $user->id)->exists()
            || LabOrder::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || Prescription::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || Admission::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || TherapyCourse::where('patient_id', $patient->id)->where('therapist_id', $user->id)->exists();
    }

    /** Aborts with 403 unless the user may read this patient's record with the given module permission. */
    public function authorizeView(User $user, Patient $patient, string $permission): void
    {
        if (! $user->hasPermission($permission)) {
            abort(403, 'ليست لديك صلاحية لهذا الإجراء.');
        }
        if (! $this->canView($user, $patient)) {
            abort(403, 'لا يمكنك فتح الملف الطبي لهذا المريض: ليس من مرضاك (لا يوجد له موعد أو خطة علاج معك).');
        }
    }

    public function authorizeWrite(User $user, Patient $patient, string $permission): void
    {
        if (! $user->hasPermission('medical_records.write')) {
            abort(403, 'ليست لديك صلاحية الكتابة في الملفات الطبية.');
        }
        $this->authorizeView($user, $patient, $permission);
    }
}
