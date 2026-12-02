<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Services\AuditLogger;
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
 */
class PatientController extends Controller
{
    use ListsResources;

    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('patients.view');

        return response()->json($this->paginateList(
            $request, Patient::with('branch:id,name'),
            searchable: ['first_name', 'last_name', 'phone', 'file_number', 'national_id'],
            filterable: ['branch_id', 'gender'],
            sortable: ['first_name', 'created_at', 'file_number'],
        ));
    }

    public function show(Patient $patient): JsonResponse
    {
        $this->authorize('patients.view');

        return response()->json(['data' => $patient->load('branch:id,name')]);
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
            $patient->branch_id ??= $request->user()->branch_id;
            $patient->created_by = $request->user()->id;
            $patient->save();

            return $patient;
        });
        $this->audit->log('patient.created', $patient, $patient->file_number);

        return response()->json(['data' => $patient], 201);
    }

    public function update(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('patients.update');
        $original = $patient->getAttributes();
        $patient->update($this->validated($request, $patient));
        $this->audit->logChanges('patient.updated', $patient, $original);

        return response()->json(['data' => $patient]);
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
            'branch_id' => ['nullable', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
        ]);
    }
}
