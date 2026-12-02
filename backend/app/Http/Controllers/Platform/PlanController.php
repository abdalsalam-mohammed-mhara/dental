<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Http\Requests\Platform\PlanRequest;
use App\Models\Module;
use App\Models\Plan;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class PlanController extends Controller
{
    public function __construct(protected AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        $this->authorize('platform.organizations.view');

        return response()->json([
            'data' => Plan::with('modules:id,code')->withCount(['subscriptions as active_subscriptions_count' => fn ($q) => $q->where('status', '!=', 'cancelled')->where('ends_at', '>', now())])
                ->orderBy('sort_order')->get()
                ->map(fn (Plan $p) => [...$p->toArray(), 'modules' => $p->modules->pluck('code')]),
        ]);
    }

    public function store(PlanRequest $request): JsonResponse
    {
        $plan = DB::transaction(function () use ($request) {
            $plan = Plan::create($request->safe()->except('modules'));
            $plan->modules()->sync(Module::whereIn('code', $request->input('modules', []))->pluck('id'));

            return $plan;
        });
        $this->audit->log('plan.created', $plan, $plan->name_ar, [], $plan->toArray());

        return response()->json(['data' => $plan->load('modules:id,code')], 201);
    }

    /** Changing a plan does not alter running subscriptions' dates/prices; module changes apply on next sync. */
    public function update(PlanRequest $request, Plan $plan): JsonResponse
    {
        $original = $plan->getAttributes();
        DB::transaction(function () use ($request, $plan) {
            $plan->update($request->safe()->except('modules'));
            if ($request->has('modules')) {
                $plan->modules()->sync(Module::whereIn('code', $request->input('modules'))->pluck('id'));
            }
        });
        $this->audit->logChanges('plan.updated', $plan, $original);

        return response()->json(['data' => $plan->load('modules:id,code')]);
    }

    /** Plans with subscribers are only deactivated, never removed. */
    public function destroy(Plan $plan): JsonResponse
    {
        $this->authorize('platform.plans.manage');

        if ($plan->subscriptions()->exists()) {
            $plan->update(['is_active' => false, 'is_public' => false]);
            $this->audit->log('plan.deactivated', $plan);

            return response()->json(['message' => 'الباقة مرتبطة باشتراكات، تم إيقافها بدلاً من حذفها.', 'data' => $plan]);
        }

        $plan->delete();
        $this->audit->log('plan.deleted', $plan);

        return response()->json(['message' => 'تم حذف الباقة.']);
    }
}
