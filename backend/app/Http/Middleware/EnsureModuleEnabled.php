<?php

namespace App\Http\Middleware;

use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** `module:inpatient` — rejects requests for modules not enabled for the organization's type/plan. */
class EnsureModuleEnabled
{
    public function __construct(protected TenantContext $tenant) {}

    public function handle(Request $request, Closure $next, string $module): Response
    {
        if (! $this->tenant->organization()?->hasModule($module)) {
            return response()->json(['message' => 'هذه الخاصية غير مفعلة في باقة مؤسستك.', 'code' => 'module_disabled', 'module' => $module], 403);
        }

        return $next($request);
    }
}
