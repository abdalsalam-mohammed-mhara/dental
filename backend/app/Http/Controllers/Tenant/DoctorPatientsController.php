<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Patient;
use App\Services\ClinicalAccess;
use App\Services\RecordSharingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * «مرضاي»: every patient the signed-in doctor treated (visits, invoices — including ones moved
 * to him —, work orders, plans, chart entries, prescriptions, labs), with last / next visit.
 * And the patient's record-sharing choice, set by the desk on his behalf.
 */
class DoctorPatientsController extends Controller
{
    public function __construct(protected ClinicalAccess $access, protected RecordSharingService $sharing) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('medical_records.view_own') || $user->hasPermission('medical_records.view_all'), 403);
        $data = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'min:1']]);

        $query = $this->access->scopeTreatedBy(Patient::query(), $user);
        if ($s = trim($data['search'] ?? '')) {
            $query->where(fn ($q) => $q->where('first_name', 'like', "%{$s}%")->orWhere('last_name', 'like', "%{$s}%")
                ->orWhere('file_number', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%"));
        }
        $page = $query->orderBy('first_name')->paginate(25, ['id', 'file_number', 'first_name', 'last_name', 'phone', 'gender', 'date_of_birth', 'record_sharing']);

        $ids = collect($page->items())->pluck('id');
        $mine = Appointment::whereIn('patient_id', $ids)->where('doctor_id', $user->id);
        $last = (clone $mine)->whereIn('status', ['completed', 'in_progress', 'arrived'])->where('starts_at', '<=', now())
            ->selectRaw('patient_id, MAX(starts_at) as at, COUNT(*) as visits')->groupBy('patient_id')->get()->keyBy('patient_id');
        $next = (clone $mine)->whereIn('status', ['scheduled', 'confirmed'])->where('starts_at', '>', now())
            ->selectRaw('patient_id, MIN(starts_at) as at')->groupBy('patient_id')->pluck('at', 'patient_id');

        $rows = collect($page->items())->map(fn (Patient $p) => $p->toArray() + [
            'last_visit_at' => $last[$p->id]->at ?? null,
            'visits' => (int) ($last[$p->id]->visits ?? 0),
            'next_visit_at' => $next[$p->id] ?? null,
            'full_record' => $this->access->seesFullRecord($user, $p),
        ]);

        return response()->json(['data' => $rows, 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]]);
    }

    public function sharing(Request $request, Patient $patient): JsonResponse
    {
        abort_unless($request->user()->hasPermission('patients.view'), 403);

        return response()->json(['data' => $this->sharing->show($patient)]);
    }

    public function updateSharing(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('patients.update');
        $data = $request->validate([
            'mode' => ['required', Rule::in(RecordSharingService::MODES)],
            'doctor_ids' => ['nullable', 'array', 'max:50'],
            'doctor_ids.*' => ['integer'],
        ]);

        return response()->json(['data' => $this->sharing->update($patient, $data['mode'], $data['doctor_ids'] ?? [], $request->user())]);
    }
}
