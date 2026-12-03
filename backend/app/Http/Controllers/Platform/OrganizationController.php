<?php

namespace App\Http\Controllers\Platform;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Http\Requests\Platform\StoreOrganizationRequest;
use App\Http\Requests\Platform\UpdateOrganizationRequest;
use App\Http\Resources\OrganizationResource;
use App\Models\AuditLog;
use App\Models\Module;
use App\Models\Organization;
use App\Models\Patient;
use App\Models\Plan;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\OrganizationProvisioner;
use App\Services\PlanLimits;
use App\Services\SubscriptionService;
use App\Support\Tenancy\TenantContext;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;

class OrganizationController extends Controller
{
    use ListsResources;

    public function __construct(
        protected AuditLogger $audit,
        protected SubscriptionService $subscriptions,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $this->authorize('platform.organizations.view');

        $query = Organization::query()
            ->with(['type', 'currentSubscription.plan'])
            ->withCount(['users', 'branches']);

        // Derived subscription filter: ?subscription=active|expired|none
        match ($request->query('subscription')) {
            'active' => $query->whereHas('subscriptions', fn ($q) => $q->where('status', '!=', 'cancelled')->where('starts_at', '<=', now())->where('ends_at', '>', now())),
            'expired' => $query->whereHas('subscriptions')->whereDoesntHave('subscriptions', fn ($q) => $q->where('status', '!=', 'cancelled')->where('ends_at', '>', now())),
            'expiring' => $query->whereHas('subscriptions', fn ($q) => $q->where('status', '!=', 'cancelled')->whereBetween('ends_at', [now(), now()->addDays(14)])),
            default => null,
        };

        return OrganizationResource::collection($this->paginateList(
            $request, $query,
            searchable: ['name', 'email', 'phone', 'city', 'slug'],
            filterable: ['status', 'organization_type_id', 'city', 'country'],
            sortable: ['name', 'created_at', 'status'],
        ));
    }

    public function store(StoreOrganizationRequest $request, OrganizationProvisioner $provisioner): JsonResponse
    {
        $org = $provisioner->create($request->validated());

        return (new OrganizationResource($org->load('modules')->loadCount(['users', 'branches'])))->response()->setStatusCode(201);
    }

    /** Administrative statistics only: counts, never patient records. */
    public function show(Organization $organization, PlanLimits $limits, TenantContext $tenant): JsonResponse
    {
        $this->authorize('platform.organizations.view');

        $organization->load(['type', 'currentSubscription.plan', 'modules'])->loadCount(['users', 'branches']);

        $stats = $tenant->withoutTenant(fn () => [
            'users_active' => User::where('organization_id', $organization->id)->where('user_type', User::TYPE_STAFF)->where('is_active', true)->count(),
            'doctors' => $limits->doctorCount($organization),
            'patients' => Patient::where('organization_id', $organization->id)->count(),
            'branches_active' => $organization->branches()->where('is_active', true)->count(),
            'last_activity_at' => AuditLog::where('organization_id', $organization->id)->max('created_at'),
            'last_login_at' => User::where('organization_id', $organization->id)->where('user_type', User::TYPE_STAFF)->max('last_login_at'),
        ]);
        // max() returns raw DB strings (stored in app timezone, no offset); send ISO-8601 like every other timestamp.
        foreach (['last_activity_at', 'last_login_at'] as $key) {
            $stats[$key] = $stats[$key] ? Carbon::parse($stats[$key], config('app.timezone'))->toIso8601String() : null;
        }

        return response()->json([
            'data' => new OrganizationResource($organization),
            'stats' => $stats,
            'limits' => $organization->currentSubscription?->plan?->only(['max_users', 'max_doctors', 'max_branches', 'max_patients']),
            'branches' => $organization->branches()->get(['id', 'name', 'code', 'city', 'is_main', 'is_active']),
            'subscriptions' => $organization->subscriptions()->with('plan:id,code,name_ar,name_en')->latest('starts_at')->limit(20)->get(),
            'payments' => $organization->payments()->latest('paid_at')->limit(20)->get(),
        ]);
    }

    public function update(UpdateOrganizationRequest $request, Organization $organization): OrganizationResource
    {
        $original = $organization->getAttributes();

        DB::transaction(function () use ($request, $organization) {
            $organization->update($request->validated());
            if ($organization->wasChanged('organization_type_id') && ($plan = $organization->currentSubscription?->plan)) {
                $this->subscriptions->syncModules($organization->load('type'), $plan);
            }
        });

        $this->audit->logChanges('organization.updated', $organization, $original);

        return new OrganizationResource($organization->load(['type', 'currentSubscription.plan', 'modules']));
    }

    /** Suspend without deleting any data; all staff tokens stop working immediately (423). */
    public function suspend(Request $request, Organization $organization): OrganizationResource
    {
        $this->authorize('platform.organizations.manage');
        $data = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        $organization->forceFill([
            'status' => Organization::STATUS_SUSPENDED,
            'suspension_reason' => $data['reason'],
            'suspended_at' => now(),
        ])->save();

        $this->audit->log('organization.suspended', $organization, $data['reason']);

        return new OrganizationResource($organization->load(['type', 'currentSubscription.plan']));
    }

    public function activate(Organization $organization): OrganizationResource
    {
        $this->authorize('platform.organizations.manage');

        $organization->forceFill(['status' => Organization::STATUS_ACTIVE, 'suspension_reason' => null, 'suspended_at' => null])->save();
        $this->audit->log('organization.activated', $organization);

        return new OrganizationResource($organization->load(['type', 'currentSubscription.plan']));
    }

    /** New subscription period / plan change. */
    public function subscribe(Request $request, Organization $organization): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $data = $request->validate([
            'plan_id' => ['required', 'exists:plans,id'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'trial' => ['sometimes', 'boolean'],
            'coupon_code' => ['nullable', 'string'],
            'auto_renew' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $sub = $this->subscriptions->subscribe($organization, Plan::findOrFail($data['plan_id']), $data);

        return response()->json(['data' => $sub->load('plan')], 201);
    }

    public function changeEndDate(Request $request, Organization $organization): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $data = $request->validate(['ends_at' => ['required', 'date']]);

        return response()->json(['data' => $this->subscriptions->changeEndDate($organization, $data['ends_at'])->load('plan')]);
    }

    /** Super admin can switch individual modules on/off beyond the plan defaults. */
    public function updateModules(Request $request, Organization $organization): JsonResponse
    {
        $this->authorize('platform.organizations.manage');
        $data = $request->validate(['modules' => ['present', 'array'], 'modules.*' => ['string', 'exists:modules,code']]);

        $before = $organization->enabledModuleCodes();
        $ids = Module::whereIn('code', $data['modules'])->where('is_core', false)->pluck('id');
        $organization->modules()->sync($ids->mapWithKeys(fn ($id) => [$id => ['is_enabled' => true]])->all());
        $organization->flushModuleCache();

        $this->audit->log('organization.modules_changed', $organization, null, ['modules' => $before], ['modules' => $organization->enabledModuleCodes()]);

        return response()->json(['modules' => $organization->enabledModuleCodes()]);
    }
}
