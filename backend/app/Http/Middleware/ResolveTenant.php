<?php

namespace App\Http\Middleware;

use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Sets the tenant from the authenticated staff user (never from headers or input) and
 * blocks suspended organizations and expired subscriptions on the server.
 */
class ResolveTenant
{
    public function __construct(protected TenantContext $tenant) {}

    public function handle(Request $request, Closure $next): Response
    {
        $org = $request->user()?->organization;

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

        $branch = $request->user()->branch;
        if ($branch && ! $branch->is_active) {
            return response()->json(['message' => 'هذا الفرع موقوف حالياً.', 'code' => 'branch_inactive'], 423);
        }

        $this->tenant->set($org);

        return $next($request);
    }
}
