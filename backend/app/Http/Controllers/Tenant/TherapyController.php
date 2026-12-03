<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Patient;
use App\Models\TherapyCourse;
use App\Models\TherapySession;
use App\Models\User;
use App\Services\TherapyService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Physiotherapy (physio.manage) and aesthetics (aesthetics.manage) courses. Each route group is
 * behind its own module middleware and passes `kind`, so one organization can have either or both.
 *
 * Users whose medical-record access is limited to their own patients see only courses they run
 * or patients they treat; others with the permission see every course of that kind.
 */
class TherapyController extends Controller
{
    use ListsResources;

    public const PERMISSIONS = ['physio' => 'physio.manage', 'aesthetic' => 'aesthetics.manage'];

    public function __construct(protected TherapyService $therapy, protected TenantContext $tenant) {}

    public function index(Request $request): JsonResponse
    {
        $kind = $this->kind($request);
        $query = TherapyCourse::with(['patient:id,file_number,first_name,last_name', 'therapist:id,name'])
            ->withCount(['sessions as done_sessions' => fn ($q) => $q->where('status', 'done')])
            ->where('kind', $kind);
        $this->scopeOwn($query, $request->user());
        if ($search = trim((string) $request->query('search', ''))) {
            $like = '%'.addcslashes($search, '%_\\').'%';
            $query->where(fn ($q) => $q->where('number', 'like', $like)->orWhere('title', 'like', $like)
                ->orWhereHas('patient', fn ($p) => $p->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('file_number', 'like', $like)));
            $request->query->remove('search');
        }

        return response()->json($this->paginateList($request, $query, [], ['status', 'patient_id', 'therapist_id'], ['created_at', 'number'], '-created_at'));
    }

    public function patientCourses(Request $request, Patient $patient): JsonResponse
    {
        $kind = $this->kind($request);
        $query = TherapyCourse::with('therapist:id,name')->withCount(['sessions as done_sessions' => fn ($q) => $q->where('status', 'done')])
            ->where('kind', $kind)->where('patient_id', $patient->id)->orderByDesc('created_at');
        $this->scopeOwn($query, $request->user());

        return response()->json(['data' => $query->get()]);
    }

    public function show(Request $request, TherapyCourse $course): JsonResponse
    {
        $this->kind($request, $course);

        return response()->json(['data' => $this->present($request, $course)]);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $kind = $this->kind($request);
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'therapist_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('is_active', true)->where('user_type', 'staff')],
            'service_id' => ['nullable', 'integer', Rule::exists('services', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'area' => ['nullable', 'string', 'max:120'],
            'diagnosis' => ['nullable', 'string', 'max:2000'],
            'goals' => ['nullable', 'string', 'max:2000'],
            'total_sessions' => ['required', 'integer', 'min:1', 'max:200'],
            'price' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'starts_on' => ['nullable', 'date'],
        ]);
        $data['therapist_id'] ??= $request->user()->id;
        $data['price'] ??= 0;

        return response()->json(['data' => $this->present($request, $this->therapy->create($kind, $patient, $data, $request->user()))], 201);
    }

    public function recordSession(Request $request, TherapyCourse $course): JsonResponse
    {
        $this->kind($request, $course);
        $data = $request->validate([
            'performed_at' => ['nullable', 'date', 'before_or_equal:now'],
            'pain_before' => ['nullable', 'integer', 'min:0', 'max:10'],
            'pain_after' => ['nullable', 'integer', 'min:0', 'max:10'],
            'details' => ['nullable', 'array', 'max:20'],
            'details.*' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $this->therapy->recordSession($course, $data, $request->user());

        return response()->json(['data' => $this->present($request, $course->fresh())], 201);
    }

    public function voidSession(Request $request, TherapyCourse $course, int $session): JsonResponse
    {
        $this->kind($request, $course);
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);
        $this->therapy->voidSession($course, TherapySession::where('therapy_course_id', $course->id)->findOrFail($session), $data['reason'], $request->user());

        return response()->json(['data' => $this->present($request, $course->fresh())]);
    }

    public function cancel(Request $request, TherapyCourse $course): JsonResponse
    {
        $this->kind($request, $course);
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->present($request, $this->therapy->cancel($course, $data['reason']))]);
    }

    public function bill(Request $request, TherapyCourse $course): JsonResponse
    {
        $this->kind($request, $course);
        $this->authorize('invoices.create');

        return response()->json(['data' => $this->therapy->bill($course, $request->user())], 201);
    }

    // ------------------------------------------------------------------

    /** The route's kind, after checking the permission (and that the course is of that kind and visible). */
    protected function kind(Request $request, ?TherapyCourse $course = null): string
    {
        $kind = $request->route('kind');
        $this->authorize(self::PERMISSIONS[$kind]);
        if ($course) {
            abort_unless($course->kind === $kind, 404);
            $visible = TherapyCourse::whereKey($course->id);
            $this->scopeOwn($visible, $request->user());
            abort_unless($visible->exists(), 404);
        }

        return $kind;
    }

    protected function present(Request $request, TherapyCourse $course): array
    {
        $course->load(['patient:id,file_number,first_name,last_name,date_of_birth,phone', 'therapist:id,name', 'service:id,name', 'invoice:id,number,status,total', 'sessions.performer:id,name']);
        $done = $course->sessions->where('status', 'done')->count();

        return [
            ...$course->toArray(),
            'done_sessions' => $done,
            'can' => [
                'record' => $course->status === 'active',
                'bill' => $course->status !== 'cancelled' && $request->user()->hasPermission('invoices.create') && (float) $course->price > 0
                    && (! $course->invoice || $course->invoice->status === 'void'),
                'cancel' => $course->status === 'active' && (! $course->invoice || $course->invoice->status === 'void'),
            ],
        ];
    }

    protected function scopeOwn(Builder $query, User $user): void
    {
        if ($user->hasPermission('medical_records.view_all') || ! $user->hasPermission('medical_records.view_own')) {
            return;
        }
        $query->where(fn ($q) => $q->where('therapist_id', $user->id)
            ->orWhereIn('patient_id', Appointment::select('patient_id')->where('doctor_id', $user->id)));
    }
}
