<?php

namespace App\Services;

use App\Models\Admission;
use App\Models\Appointment;
use App\Models\DentalChartEntry;
use App\Models\Invoice;
use App\Models\LabOrder;
use App\Models\Patient;
use App\Models\PatientRecordShare;
use App\Models\Prescription;
use App\Models\TherapyCourse;
use App\Models\TreatmentPlan;
use App\Models\User;
use App\Models\VisitOrder;

/**
 * Who may open a patient's clinical record (chart, treatment plans).
 *
 * - medical_records.view_all: any patient of the organization.
 * - medical_records.view_own: only patients the user treats, meaning the user has an
 *   appointment with them, is the doctor on one of their plans, lab orders, prescriptions, stays or therapy courses, or wrote a chart entry.
 * - Writing also needs medical_records.write and the module permission.
 *
 * The patient chooses how much of the file each treating doctor sees (patients.record_sharing):
 * - all (default): every doctor who treats him sees the whole file;
 * - separate: each doctor sees only what he recorded himself (chart, plans, visit records, labs, prescriptions);
 * - selected: only the doctors he chose (patient_record_shares) see it all, the others their own part.
 * medical_records.view_all always sees everything.
 *
 * Administrative staff (reception, accounting) never see findings; they bill completed
 * procedures through the invoice screen, which shows only service, tooth and price.
 */
class ClinicalAccess
{
    public function __construct(protected RecordAccessLog $log) {}

    /** Allergies, chronic diseases, medications, history: the care team, and the desk that fills the intake form. */
    public function seesMedicalBackground(User $user): bool
    {
        foreach (['medical_records.view_all', 'medical_records.view_own', 'nursing.write', 'pharmacy.manage', 'patients.update'] as $permission) {
            if ($user->hasPermission($permission)) {
                return true;
            }
        }

        return false;
    }

    public function canView(User $user, Patient $patient): bool
    {
        if ($user->hasPermission('medical_records.view_all')) {
            return true;
        }
        if (! $user->hasPermission('medical_records.view_own')) {
            return false;
        }

        return $this->treats($user, $patient);
    }

    /** The doctor has a visit, plan, record, invoice or work order with the patient. */
    public function treats(User $user, Patient $patient): bool
    {
        return Appointment::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || Invoice::where('patient_id', $patient->id)->where('doctor_id', $user->id)->where('status', '!=', Invoice::STATUS_VOID)->exists()
            || VisitOrder::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || TreatmentPlan::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || DentalChartEntry::where('patient_id', $patient->id)->where('recorded_by', $user->id)->exists()
            || LabOrder::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || Prescription::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || Admission::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists()
            || TherapyCourse::where('patient_id', $patient->id)->where('therapist_id', $user->id)->exists();
    }

    /**
     * Patients the doctor treats (same sources as treats(), the main ones), as a where-in on patients.id.
     * Used by «مرضاي».
     */
    public function scopeTreatedBy($query, User $user)
    {
        $id = $user->id;

        return $query->where(fn ($q) => $q
            ->whereIn('id', Appointment::select('patient_id')->where('doctor_id', $id))
            ->orWhereIn('id', Invoice::select('patient_id')->where('doctor_id', $id)->where('status', '!=', Invoice::STATUS_VOID))
            ->orWhereIn('id', VisitOrder::select('patient_id')->where('doctor_id', $id))
            ->orWhereIn('id', TreatmentPlan::select('patient_id')->where('doctor_id', $id))
            ->orWhereIn('id', DentalChartEntry::select('patient_id')->where('recorded_by', $id))
            ->orWhereIn('id', Prescription::select('patient_id')->where('doctor_id', $id))
            ->orWhereIn('id', LabOrder::select('patient_id')->where('doctor_id', $id)));
    }

    /** The doctors who treated the patient (for the patient's sharing choice). */
    public function treatingDoctors(Patient $patient)
    {
        $pid = $patient->id;
        $ids = Appointment::where('patient_id', $pid)->pluck('doctor_id')
            ->merge(Invoice::where('patient_id', $pid)->where('status', '!=', Invoice::STATUS_VOID)->pluck('doctor_id'))
            ->merge(VisitOrder::where('patient_id', $pid)->pluck('doctor_id'))
            ->merge(TreatmentPlan::where('patient_id', $pid)->pluck('doctor_id'))
            ->filter()->unique()->values();

        return User::whereIn('id', $ids)->where('organization_id', $patient->organization_id)->orderBy('name')->get(['id', 'name']);
    }

    /** Sees the whole file (not only his own records), following the patient's choice. */
    public function seesFullRecord(User $user, Patient $patient): bool
    {
        if ($user->hasPermission('medical_records.view_all')) {
            return true;
        }

        return match ($patient->record_sharing ?? 'all') {
            'separate' => false,
            'selected' => PatientRecordShare::where('patient_id', $patient->id)->where('doctor_id', $user->id)->exists(),
            default => true,
        };
    }

    /**
     * Limits a clinical query to the user's own records when he does not see the whole file.
     * $column is the column naming the doctor / author of the record.
     */
    public function scopeRecords($query, User $user, Patient $patient, string $column)
    {
        return $this->seesFullRecord($user, $patient) ? $query : $query->where($column, $user->id);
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
        $this->log->record($user, $patient, RecordAccessLog::CLINICAL);
    }

    public function authorizeWrite(User $user, Patient $patient, string $permission): void
    {
        if (! $user->hasPermission('medical_records.write')) {
            abort(403, 'ليست لديك صلاحية الكتابة في الملفات الطبية.');
        }
        $this->authorizeView($user, $patient, $permission);
    }
}
