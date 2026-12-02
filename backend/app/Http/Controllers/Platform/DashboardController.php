<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Models\LoginActivity;
use App\Models\Organization;
use App\Models\OrganizationType;
use App\Models\Patient;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\SubscriptionPayment;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Collection;

/**
 * Platform-wide KPIs. Patient data appears here only as an aggregate count.
 */
class DashboardController extends Controller
{
    public function __invoke(TenantContext $tenant): JsonResponse
    {
        $this->authorize('platform.dashboard.view');

        $now = CarbonImmutable::now();
        $monthStart = $now->startOfMonth();
        $prevMonthStart = $monthStart->subMonth();

        $validOrgIds = Subscription::where('status', '!=', Subscription::STATUS_CANCELLED)
            ->where('starts_at', '<=', $now)->where('ends_at', '>', $now)
            ->distinct()->pluck('organization_id');
        $orgsWithSubs = Subscription::distinct()->pluck('organization_id');

        $typeCounts = Organization::query()->selectRaw('organization_type_id, count(*) as total')
            ->groupBy('organization_type_id')->pluck('total', 'organization_type_id');
        $types = OrganizationType::orderBy('sort_order')->get();

        $newThisMonth = Organization::where('created_at', '>=', $monthStart)->count();
        $newPrevMonth = Organization::whereBetween('created_at', [$prevMonthStart, $monthStart])->count();

        $paid = SubscriptionPayment::where('status', 'paid');
        $revenueThisMonth = (float) (clone $paid)->where('paid_at', '>=', $monthStart)->sum('amount');
        $revenuePrevMonth = (float) (clone $paid)->whereBetween('paid_at', [$prevMonthStart, $monthStart])->sum('amount');

        $doctorUserIds = User::where('user_type', User::TYPE_STAFF)->whereHas('roles', fn ($q) => $q->where('code', 'doctor'))->pluck('id');

        return response()->json([
            'kpis' => [
                'organizations_total' => Organization::count(),
                'organizations_active' => Organization::where('status', Organization::STATUS_ACTIVE)->whereIn('id', $validOrgIds)->count(),
                'organizations_suspended' => Organization::where('status', Organization::STATUS_SUSPENDED)->count(),
                'organizations_new_this_month' => $newThisMonth,
                'growth_rate' => $this->growth($newThisMonth, $newPrevMonth),
                'subscriptions_active' => $validOrgIds->count(),
                'subscriptions_expired' => $orgsWithSubs->diff($validOrgIds)->count(),
                'subscriptions_expiring_14d' => Subscription::where('status', '!=', 'cancelled')->whereBetween('ends_at', [$now, $now->addDays(14)])->distinct()->count('organization_id'),
                'users_total' => User::where('user_type', User::TYPE_STAFF)->count(),
                'users_active_30d' => User::where('user_type', User::TYPE_STAFF)->where('last_login_at', '>=', $now->subDays(30))->count(),
                'doctors_total' => $doctorUserIds->count(),
                'patients_total' => $tenant->withoutTenant(fn () => Patient::count()),
                'revenue_total' => (float) (clone $paid)->sum('amount'),
                'revenue_this_month' => $revenueThisMonth,
                'revenue_growth_rate' => $this->growth($revenueThisMonth, $revenuePrevMonth),
            ],
            'by_type' => $types->map(fn ($t) => [
                'code' => $t->code, 'name_ar' => $t->name_ar, 'name_en' => $t->name_en, 'total' => (int) ($typeCounts[$t->id] ?? 0),
            ]),
            'by_plan' => Plan::withTrashed()->get()->map(fn ($p) => [
                'code' => $p->code, 'name_ar' => $p->name_ar, 'name_en' => $p->name_en,
                'active' => Subscription::where('plan_id', $p->id)->whereIn('organization_id', $validOrgIds)
                    ->where('starts_at', '<=', $now)->where('ends_at', '>', $now)->distinct()->count('organization_id'),
            ])->values(),
            'series' => [
                'organizations' => $this->monthly(Organization::query()->get(['created_at'])->pluck('created_at'), $now),
                'users' => $this->monthly(User::where('user_type', User::TYPE_STAFF)->get(['created_at'])->pluck('created_at'), $now),
                'revenue' => $this->monthlySum((clone $paid)->where('paid_at', '>=', $now->subMonths(11)->startOfMonth())->get(['paid_at', 'amount']), $now),
                'logins' => $this->monthly(LoginActivity::where('successful', true)->where('created_at', '>=', $now->subMonths(11)->startOfMonth())->get(['created_at'])->pluck('created_at'), $now),
            ],
            'recent_organizations' => Organization::with('type:id,code,name_ar,name_en')->latest()->limit(5)->get(['id', 'name', 'organization_type_id', 'status', 'created_at']),
        ]);
    }

    protected function growth(float $current, float $previous): ?float
    {
        if ($previous == 0.0) {
            return $current > 0 ? 100.0 : null;
        }

        return round((($current - $previous) / $previous) * 100, 1);
    }

    /** Last 12 months, oldest first: [{month: '2026-01', total: n}] (portable across MySQL/SQLite). */
    protected function monthly(Collection $dates, CarbonImmutable $now): array
    {
        $counts = $dates->filter()->countBy(fn ($d) => $d->format('Y-m'));

        return collect(range(11, 0))->map(function ($i) use ($now, $counts) {
            $key = $now->subMonths($i)->format('Y-m');

            return ['month' => $key, 'total' => (int) ($counts[$key] ?? 0)];
        })->all();
    }

    protected function monthlySum(Collection $payments, CarbonImmutable $now): array
    {
        $sums = $payments->groupBy(fn ($p) => $p->paid_at->format('Y-m'))->map(fn ($g) => $g->sum('amount'));

        return collect(range(11, 0))->map(function ($i) use ($now, $sums) {
            $key = $now->subMonths($i)->format('Y-m');

            return ['month' => $key, 'total' => round((float) ($sums[$key] ?? 0), 2)];
        })->all();
    }
}
