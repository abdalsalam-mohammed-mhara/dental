<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Keeps the platform API and the tenant API apart: `user.type:platform` / `user.type:staff`.
 * A super admin token can never call tenant endpoints (and so never reads patient data through them).
 */
class EnsureUserType
{
    public function handle(Request $request, Closure $next, string $type): Response
    {
        $user = $request->user();

        if (! $user || $user->user_type !== $type) {
            return response()->json(['message' => 'هذا الحساب لا يملك الوصول إلى هذا الجزء من النظام.', 'code' => 'wrong_account_type'], 403);
        }

        if (! $user->is_active) {
            $user->currentAccessToken()?->delete();

            return response()->json(['message' => 'هذا الحساب معطل.', 'code' => 'account_disabled'], 403);
        }

        return $next($request);
    }
}
