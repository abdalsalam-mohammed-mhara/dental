<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Services\AuditLogger;
use App\Services\ClinicalAccess;
use App\Services\RecordAccessLog;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Patient registry (administrative data). Clinical records come in the next phase with
 * their own permission (medical_records.*) and access logging.
 * Route-model binding goes through the tenant scope, so another organization's patient is a 404.
 *
 * Branches: a patient file is SHARED by all branches of the organization (a patient may visit
 * any branch and must not get a duplicate file). The list shows the patients registered in the
 * user's current branch(es); a search looks across the organization so reception can find a
 * returning patient. Appointments, invoices, lab orders etc. inside the file stay branch-scoped.
 */
class PatientController extends Controller
{
    use ListsResources;

    public function __construct(
        protected AuditLogger $audit,
        protected TenantContext $tenant,
        protected BranchContext $branches,
        protected ClinicalAccess $clinical,
        protected RecordAccessLog $accessLog,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('patients.view');

        $query = Patient::with('branch:id,name');
        $ids = $this->branches->visibleIds();
        if ($ids !== null && trim((string) $request->query('search', '')) === '') {
            $query->whereIn('branch_id', $ids);
        }

        return response()->json($this->paginateList(
            $request, $query,
            searchable: ['first_name', 'last_name', 'phone', 'file_number', 'national_id'],
            filterable: ['branch_id', 'gender'],
            sortable: ['first_name', 'created_at', 'file_number'],
        ));
    }

    public function show(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('patients.view');
        $this->accessLog->record($request->user(), $patient, RecordAccessLog::FILE);

        return response()->json(['data' => $this->present($request, $patient->load('branch:id,name'))]);
    }

    protected function present(Request $request, Patient $patient): Patient
    {
        return $this->clinical->seesMedicalBackground($request->user()) ? $patient->makeVisible(Patient::MEDICAL) : $patient;
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('patients.create');
        $data = $this->validated($request);

        $org = $this->tenant->organization();
        $max = $org->currentSubscription?->plan?->max_patients;
        if ($max !== null && Patient::count() >= $max) {
            throw ValidationException::withMessages(['plan' => "وصلت المؤسسة للحد الأقصى من المرضى في باقتها ({$max})."]);
        }

        $patient = DB::transaction(function () use ($data, $request) {
            $patient = new Patient($data);
            $patient->file_number = $data['file_number'] ?? $this->nextFileNumber();
            $patient->branch_id ??= $this->branches->defaultBranchId() ?? $request->user()->branch_id;
            abort_unless($this->branches->allows($patient->branch_id), 403, 'لا تملك صلاحية العمل على هذا الفرع.');
            $patient->created_by = $request->user()->id;
            $patient->save();

            return $patient;
        });
        $this->audit->log('patient.created', $patient, $patient->file_number);

        return response()->json(['data' => $this->present($request, $patient)], 201);
    }

    public function update(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('patients.update');
        $original = $patient->getAttributes();
        $data = $this->validated($request, $patient);
        if (array_key_exists('branch_id', $data) && (int) $data['branch_id'] !== (int) $patient->branch_id) {
            abort_unless($this->branches->allows($data['branch_id'] === null ? null : (int) $data['branch_id']), 403, 'لا تملك صلاحية العمل على هذا الفرع.');
        }
        $patient->update($data);
        $this->audit->logChanges('patient.updated', $patient, $original);

        return response()->json(['data' => $this->present($request, $patient)]);
    }

    /** Soft delete only: medical and financial history is kept. */
    public function destroy(Patient $patient): JsonResponse
    {
        $this->authorize('patients.delete');
        $patient->delete();
        $this->audit->log('patient.deleted', $patient, $patient->file_number);

        return response()->json(['message' => 'تم أرشفة ملف المريض.']);
    }

    protected function nextFileNumber(): string
    {
        // Serialized per organization inside the surrounding transaction.
        $last = Patient::withTrashed()->lockForUpdate()->where('file_number', 'like', 'P-%')->orderByDesc('id')->value('file_number');
        $seq = $last ? ((int) substr($last, 2)) + 1 : 1;

        return 'P-'.str_pad((string) $seq, 6, '0', STR_PAD_LEFT);
    }

    protected function validated(Request $request, ?Patient $patient = null): array
    {
        $orgId = $this->tenant->id();

        return $request->validate([
            'first_name' => [$patient ? 'sometimes' : 'required', 'string', 'max:80'],
            'last_name' => ['nullable', 'string', 'max:80'],
            'file_number' => ['nullable', 'string', 'max:30', Rule::unique('patients', 'file_number')->where('organization_id', $orgId)->ignore($patient?->id)],
            'gender' => ['nullable', 'in:male,female'],
            'date_of_birth' => ['nullable', 'date', 'before_or_equal:today'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:150'],
            'national_id' => ['nullable', 'string', 'max:40'],
            'blood_type' => ['nullable', 'in:A+,A-,B+,B-,AB+,AB-,O+,O-'],
            'address' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'allergies' => ['nullable', 'string', 'max:1000'],
            'chronic_diseases' => ['nullable', 'string', 'max:1000'],
            'current_medications' => ['nullable', 'string', 'max:1000'],
            'medical_history' => ['nullable', 'string', 'max:5000'],
            'emergency_contact_name' => ['nullable', 'string', 'max:100'],
            'emergency_contact_phone' => ['nullable', 'string', 'max:30'],
            'branch_id' => ['nullable', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
        ]);
    }
}
