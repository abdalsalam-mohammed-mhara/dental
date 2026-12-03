<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Services\AuditLogger;
use App\Services\PlanLimits;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BranchController extends Controller
{
    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant, protected BranchContext $branches) {}

    public function index(): JsonResponse
    {
        // Every staff member may list THEIR branches (branch switcher, forms); org owners see all.
        $query = Branch::orderByDesc('is_main')->orderBy('name');
        if (! $this->branches->isUnrestricted()) {
            $query->whereIn('id', $this->branches->accessibleIds());
        }

        return response()->json(['data' => $query->get()]);
    }

    public function store(Request $request, PlanLimits $limits): JsonResponse
    {
        $this->authorize('branches.manage');
        abort_unless($this->branches->isUnrestricted(), 403, 'إضافة فرع جديد متاحة لمن يملك صلاحية كل الفروع فقط.');
        $limits->ensureCanAddBranch($this->tenant->organization());

        $branch = Branch::create($this->validated($request) + ['is_main' => false]);
        $this->audit->log('branch.created', $branch, $branch->name);

        return response()->json(['data' => $branch], 201);
    }

    public function update(Request $request, Branch $branch): JsonResponse
    {
        $this->authorize('branches.manage');
        abort_unless($this->branches->allows($branch->id), 404);
        $original = $branch->getAttributes();
        $data = $this->validated($request, $branch);
        abort_if($branch->is_main && array_key_exists('is_active', $data) && ! $data['is_active'], 422, 'لا يمكن إيقاف الفرع الرئيسي.');

        $branch->update($data);
        $this->audit->logChanges('branch.updated', $branch, $original);

        return response()->json(['data' => $branch]);
    }

    protected function validated(Request $request, ?Branch $branch = null): array
    {
        $req = $branch ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$req, 'string', 'max:100'],
            'code' => [$req, 'alpha_dash', 'max:30', Rule::unique('branches', 'code')->where('organization_id', $this->tenant->id())->ignore($branch?->id)],
            'phone' => ['nullable', 'string', 'max:30'],
            'city' => ['nullable', 'string', 'max:80'],
            'address' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
