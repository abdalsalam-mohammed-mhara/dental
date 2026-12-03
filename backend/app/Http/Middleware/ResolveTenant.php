<?php

namespace App\Http\Middleware;

use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Sets the tenant from the authenticated staff user (never from headers or input) and
 * blocks suspended organizations and expired subscriptions on the server.
 *
 * For staff it also resolves the branch: the app always works inside ONE branch. The branches
 * come from the server-side assignment; X-Branch-Id picks one of them (absent = the user's
 * default branch, or their first branch). Any other id is refused.
 */
class ResolveTenant
{
    public function __construct(protected TenantContext $tenant, protected BranchContext $branches) {}

    public function handle(Request $request, Closure $next): Response
    {
        $this->branches->clear();
        $user = $request->user();
        $org = $user?->organization;

        if (! $org) {
            return response()->json(['message' => 'الحساب غير مرتبط بمؤسسة.', 'code' => 'no_organization'], 403);
        }

        if ($org->isSuspended()) {
            return response()->json([
                'message' => 'هذه المؤسسة موقوفة من قبل إدارة المنصة.',
                'code' => 'organization_suspended',
                'reason' => $org->suspension_reason,
            ], 423);
        }

        if (! $org->hasValidSubscription()) {
            return response()->json([
                'message' => 'انتهى اشتراك المؤسسة. يرجى التواصل مع إدارة المنصة للتجديد.',
                'code' => 'subscription_expired',
                'ended_at' => $org->currentSubscription?->ends_at?->toIso8601String(),
            ], 402);
        }

        $this->tenant->set($org);

        if ($user->isStaff()) {
            $all = $user->hasAllBranches();
            $accessible = $user->accessibleBranches();
            if (! $all && $accessible->isEmpty()) {
                $this->tenant->set(null);

                return response()->json(['message' => 'لا يوجد فرع نشط مسند إليك. تواصل مع مدير المؤسسة.', 'code' => 'branch_inactive'], 423);
            }

            $requested = $request->header('X-Branch-Id');
            if ($requested !== null && $requested !== '') {
                $current = ctype_digit((string) $requested) ? (int) $requested : -1;
                if (! $accessible->contains('id', $current)) {
                    $this->tenant->set(null);

                    return response()->json(['message' => 'لا تملك صلاحية الوصول إلى هذا الفرع.', 'code' => 'branch_forbidden'], 403);
                }
            } else {
                $selectable = $accessible->where('is_active', true);
                $current = $selectable->contains('id', $user->branch_id) ? (int) $user->branch_id : (int) ($selectable->first() ?? $accessible->first())->id;
            }

            $this->branches->set($accessible->pluck('id')->all(), $all, $current, $user->branch_id);
        }

        return $next($request);
    }
}
