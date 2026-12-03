<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Admission;
use App\Models\Bed;
use App\Models\Patient;
use App\Models\User;
use App\Models\Ward;
use App\Services\AuditLogger;
use App\Services\ClinicalAccess;
use App\Services\InpatientService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Inpatient (module: inpatient).
 *
 * - inpatient.view: bed board and stays (who is where). Diagnosis, discharge summary and nursing
 *   notes are medical: shown to inpatient.manage, nursing.write, or users who may open the record.
 * - inpatient.manage: wards, beds, admit, transfer, discharge, bill (with invoices.create).
 * - nursing.write: vitals and nursing notes on open stays.
 */
class InpatientController extends Controller
{
    use ListsResources;

    public function __construct(protected InpatientService $inpatient, protected ClinicalAccess $access, protected AuditLogger $audit, protected TenantContext $tenant) {}

    // ---------------- Wards & beds ----------------

    /** Bed board: every ward with its beds and the current occupant. */
    public function board(Request $request): JsonResponse
    {
        $this->authorize('inpatient.view');
        $wards = Ward::with(['beds.currentAdmission:id,bed_id,number,patient_id,admitted_at,doctor_id', 'beds.currentAdmission.patient:id,file_number,first_name,last_name', 'beds.currentAdmission.doctor:id,name'])
            ->when(! $request->boolean('all'), fn ($q) => $q->where('is_active', true))->orderBy('name')->get();

        return response()->json(['data' => $wards]);
    }

    public function storeWard(Request $request): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $data = $this->validatedWard($request);
        $ward = Ward::create($data);
        foreach ($request->validate(['beds' => ['nullable', 'array', 'max:100'], 'beds.*' => ['string', 'max:30', 'distinct']])['beds'] ?? [] as $code) {
            $ward->beds()->create(['code' => $code]);
        }
        $this->audit->log('ward.created', $ward, $ward->name);

        return response()->json(['data' => $ward->load('beds')], 201);
    }

    public function updateWard(Request $request, Ward $ward): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $original = $ward->getAttributes();
        $ward->update($this->validatedWard($request, $ward));
        $this->audit->logChanges('ward.updated', $ward, $original);

        return response()->json(['data' => $ward->load('beds')]);
    }

    public function storeBed(Request $request, Ward $ward): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $data = $request->validate(['code' => ['required', 'string', 'max:30', Rule::unique('beds', 'code')->where('ward_id', $ward->id)]]);

        return response()->json(['data' => $ward->beds()->create($data)], 201);
    }

    public function updateBed(Request $request, Bed $bed): JsonResponse
    {
        $this->authorize('inpatient.manage');
        abort_unless($bed->ward()->exists(), 404); // the ward (and so the bed) is in another branch
        $data = $request->validate([
            'code' => ['sometimes', 'string', 'max:30', Rule::unique('beds', 'code')->where('ward_id', $bed->ward_id)->ignore($bed->id)],
            'is_active' => ['sometimes', 'boolean'],
        ]);
        if (($data['is_active'] ?? true) === false && Admission::where('bed_id', $bed->id)->where('status', 'admitted')->exists()) {
            abort(422, 'السرير مشغول؛ انقل المريض أولاً.');
        }
        $bed->update($data);

        return response()->json(['data' => $bed]);
    }

    // ---------------- Admissions ----------------

    public function index(Request $request): JsonResponse
    {
        $this->authorize('inpatient.view');
        $query = Admission::with(['patient:id,file_number,first_name,last_name', 'doctor:id,name', 'bed:id,code,ward_id', 'bed.ward:id,name']);
        $this->whereLocalDateRange($request, $query, 'admitted_at');
        if ($search = trim((string) $request->query('search', ''))) {
            $like = '%'.addcslashes($search, '%_\\').'%';
            $query->where(fn ($q) => $q->where('number', 'like', $like)
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('file_number', 'like', $like)));
            $request->query->remove('search');
        }
        $page = $this->paginateList($request, $query, [], ['status', 'patient_id', 'doctor_id'], ['admitted_at', 'discharged_at'], '-admitted_at');
        $page->getCollection()->transform(fn (Admission $a) => $a->makeHidden(['diagnosis', 'discharge_summary', 'reason']));

        return response()->json($page);
    }

    public function patientAdmissions(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('inpatient.view');
        $list = Admission::with(['doctor:id,name', 'bed:id,code,ward_id', 'bed.ward:id,name'])->where('patient_id', $patient->id)->orderByDesc('admitted_at')->get();
        if (! $this->clinical($request->user(), $patient)) {
            $list->each->makeHidden(['diagnosis', 'discharge_summary', 'reason']);
        }

        return response()->json(['data' => $list]);
    }

    public function show(Request $request, Admission $admission): JsonResponse
    {
        $this->authorize('inpatient.view');

        return response()->json(['data' => $this->present($request, $admission)]);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $data = $request->validate([
            'bed_id' => ['required', 'integer'],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $this->tenant->id())->where('is_active', true)->where('user_type', 'staff')],
            'admitted_at' => ['nullable', 'date', 'before_or_equal:now'],
            'reason' => ['nullable', 'string', 'max:2000'],
            'diagnosis' => ['nullable', 'string', 'max:2000'],
        ]);

        return response()->json(['data' => $this->present($request, $this->inpatient->admit($patient, $data, $request->user()))], 201);
    }

    public function transfer(Request $request, Admission $admission): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $data = $request->validate(['bed_id' => ['required', 'integer'], 'note' => ['nullable', 'string', 'max:255']]);

        return response()->json(['data' => $this->present($request, $this->inpatient->transfer($admission, $data['bed_id'], $data['note'] ?? null, $request->user()))]);
    }

    public function discharge(Request $request, Admission $admission): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $data = $request->validate([
            'discharged_at' => ['nullable', 'date', 'before_or_equal:now'],
            'discharge_type' => ['nullable', Rule::in(['home', 'transfer', 'against_advice', 'deceased'])],
            'discharge_summary' => ['nullable', 'string', 'max:5000'],
        ]);

        return response()->json(['data' => $this->present($request, $this->inpatient->discharge($admission, $data, $request->user()))]);
    }

    public function cancel(Request $request, Admission $admission): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->present($request, $this->inpatient->cancel($admission, $data['reason'], $request->user()))]);
    }

    public function addNote(Request $request, Admission $admission): JsonResponse
    {
        $this->authorize('nursing.write');
        $data = $request->validate([
            'temperature' => ['nullable', 'numeric', 'min:30', 'max:45'],
            'pulse' => ['nullable', 'integer', 'min:20', 'max:250'],
            'bp_systolic' => ['nullable', 'integer', 'min:40', 'max:300'],
            'bp_diastolic' => ['nullable', 'integer', 'min:20', 'max:200'],
            'resp_rate' => ['nullable', 'integer', 'min:4', 'max:80'],
            'spo2' => ['nullable', 'integer', 'min:50', 'max:100'],
            'note' => ['nullable', 'string', 'max:3000', 'required_without_all:temperature,pulse,bp_systolic,bp_diastolic,resp_rate,spo2'],
        ]);
        $this->inpatient->addNote($admission, $data, $request->user());

        return response()->json(['data' => $this->present($request, $admission->fresh())], 201);
    }

    public function bill(Request $request, Admission $admission): JsonResponse
    {
        $this->authorize('inpatient.manage');
        $this->authorize('invoices.create');

        return response()->json(['data' => $this->inpatient->bill($admission, $request->user())], 201);
    }

    // ------------------------------------------------------------------

    protected function clinical(User $user, Patient $patient): bool
    {
        return $user->hasPermission('inpatient.manage') || $user->hasPermission('nursing.write') || $this->access->canView($user, $patient);
    }

    protected function present(Request $request, Admission $admission): array
    {
        $user = $request->user();
        $admission->load(['patient:id,file_number,first_name,last_name,gender,date_of_birth,phone,blood_type', 'doctor:id,name', 'bed:id,code,ward_id', 'bed.ward:id,name,daily_rate',
            'events.fromBed:id,code,ward_id', 'events.toBed:id,code,ward_id', 'events.user:id,name', 'invoice:id,number,status,total']);
        $clinical = $this->clinical($user, $admission->patient);
        $data = $admission->toArray();
        $data['notes'] = $clinical ? $admission->notes()->with('user:id,name')->get() : [];
        if (! $clinical) {
            unset($data['diagnosis'], $data['discharge_summary'], $data['reason']);
        }

        return [
            ...$data,
            'segments' => $this->inpatient->staySegments($admission),
            'can' => [
                'clinical' => $clinical,
                'manage' => $user->hasPermission('inpatient.manage') && $admission->status === 'admitted',
                'note' => $user->hasPermission('nursing.write') && $admission->status === 'admitted',
                'bill' => $user->hasPermission('inpatient.manage') && $user->hasPermission('invoices.create') && $admission->status === 'discharged'
                    && (! $admission->invoice || $admission->invoice->status === 'void'),
            ],
        ];
    }

    protected function validatedWard(Request $request, ?Ward $ward = null): array
    {
        $req = $ward ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:100'],
            'type' => ['nullable', 'string', 'max:30'],
            'daily_rate' => [$req, 'numeric', 'min:0', 'max:9999999'],
            'branch_id' => ['nullable', 'integer', Rule::exists('branches', 'id')->where('organization_id', $this->tenant->id())->whereNull('deleted_at')],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
