<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Service;
use App\Services\AuditLogger;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ServiceController extends Controller
{
    use ListsResources;

    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    /** Readable by anyone who books or bills. */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasPermission('services.manage') || $user->hasPermission('invoices.create') || $user->hasPermission('appointments.view'), 403);

        return response()->json($this->paginateList($request, Service::query(), ['name', 'code', 'category'], ['category', 'is_active'], ['name', 'price', 'created_at'], 'name'));
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('services.manage');
        $service = Service::create($this->validated($request));
        $this->audit->log('service.created', $service, $service->name);

        return response()->json(['data' => $service], 201);
    }

    /** Price changes affect new invoices only; issued invoices keep their prices. */
    public function update(Request $request, Service $service): JsonResponse
    {
        $this->authorize('services.manage');
        $original = $service->getAttributes();
        $service->update($this->validated($request, $service));
        $this->audit->logChanges('service.updated', $service, $original);

        return response()->json(['data' => $service]);
    }

    public function destroy(Service $service): JsonResponse
    {
        $this->authorize('services.manage');
        $service->delete();
        $this->audit->log('service.deleted', $service, $service->name);

        return response()->json(['message' => 'تم حذف الخدمة.']);
    }

    protected function validated(Request $request, ?Service $service = null): array
    {
        $req = $service ? 'sometimes' : 'required';

        return $request->validate([
            'code' => ['nullable', 'alpha_dash', 'max:30', Rule::unique('services', 'code')->where('organization_id', $this->tenant->id())->ignore($service?->id)],
            'name' => [$req, 'string', 'max:150'],
            'category' => ['nullable', 'string', 'max:60'],
            'price' => [$req, 'numeric', 'min:0', 'max:9999999'],
            'duration_minutes' => ['sometimes', 'integer', 'min:5', 'max:720'],
            'is_active' => ['sometimes', 'boolean'],
            'commission_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
        ]);
    }
}
