<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\ConsentTemplate;
use App\Models\Patient;
use App\Models\PatientConsent;
use App\Models\User;
use App\Services\ConsentService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Consent forms: whoever holds consents.manage collects signatures; the texts belong to settings.manage. */
class ConsentController extends Controller
{
    public function __construct(protected ConsentService $consents, protected TenantContext $tenant) {}

    public function templates(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('consents.manage') || $user->hasPermission('settings.manage'), 403);
        $query = ConsentTemplate::orderBy('id');
        if (! $user->hasPermission('settings.manage')) {
            $query->where('is_active', true);
        }

        return response()->json(['data' => $query->get(['id', 'title', 'body', 'is_active'])]);
    }

    public function storeTemplate(Request $request): JsonResponse
    {
        $this->authorize('settings.manage');

        return response()->json(['data' => ConsentTemplate::create($this->templateData($request))], 201);
    }

    public function updateTemplate(Request $request, ConsentTemplate $template): JsonResponse
    {
        $this->authorize('settings.manage');
        $template->update($this->templateData($request, true));

        return response()->json(['data' => $template]);
    }

    /** Loads the ready-made drafts the organization does not have yet. */
    public function starters(): JsonResponse
    {
        $this->authorize('settings.manage');
        foreach (ConsentService::STARTERS as $starter) {
            ConsentTemplate::firstOrCreate(['title' => $starter['title']], ['body' => $starter['body']]);
        }

        return response()->json(['data' => ConsentTemplate::orderBy('id')->get(['id', 'title', 'body', 'is_active'])]);
    }

    public function index(Patient $patient): JsonResponse
    {
        $this->authorize('consents.manage');

        return response()->json(['data' => PatientConsent::with(['doctor:id,name', 'collector:id,name'])->where('patient_id', $patient->id)->orderByDesc('signed_at')->get()]);
    }

    /** What the patient will read and sign. */
    public function preview(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('consents.manage');
        [$template, $doctor, $data] = $this->form($request);

        return response()->json(['data' => $this->consents->render($template, $patient, $doctor, $data['procedure'] ?? null)]);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('consents.manage');
        [$template, $doctor, $data] = $this->form($request, [
            'signer_name' => ['required', 'string', 'max:120'],
            'signer_relation' => ['required', 'in:self,guardian'],
            'signature' => ['required', 'string', 'max:500000'],
        ]);

        return response()->json(['data' => $this->consents->sign($template, $patient, $doctor, $data, $request)], 201);
    }

    public function show(PatientConsent $consent): JsonResponse
    {
        $this->authorize('consents.manage');
        $consent->load(['patient:id,file_number,first_name,last_name', 'doctor:id,name', 'collector:id,name']);

        return response()->json(['data' => [...$consent->toArray(), ...$this->consents->proof($consent)]]);
    }

    public function revoke(Request $request, PatientConsent $consent): JsonResponse
    {
        $this->authorize('consents.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        return response()->json(['data' => $this->consents->revoke($consent, $data['reason'])]);
    }

    /** @return array{ConsentTemplate, ?User, array} */
    protected function form(Request $request, array $extra = []): array
    {
        $orgId = $this->tenant->id();
        $data = $request->validate([
            'template_id' => ['required', 'integer', Rule::exists('consent_templates', 'id')->where('organization_id', $orgId)->where('is_active', true)],
            'doctor_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('organization_id', $orgId)->where('user_type', User::TYPE_STAFF)],
            'procedure' => ['nullable', 'string', 'max:150'],
            ...$extra,
        ]);

        return [ConsentTemplate::findOrFail($data['template_id']), empty($data['doctor_id']) ? null : User::find($data['doctor_id']), $data];
    }

    protected function templateData(Request $request, bool $updating = false): array
    {
        $req = $updating ? 'sometimes' : 'required';

        return $request->validate([
            'title' => [$req, 'string', 'max:150'],
            'body' => [$req, 'string', 'max:10000'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
