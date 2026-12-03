<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Permission;
use App\Models\Role;
use App\Services\AuditLogger;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Organization roles: the defaults plus custom roles, with fine-grained permissions. */
class RoleController extends Controller
{
    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    /** Readable by role managers and by staff managers (who assign roles to users). */
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->hasPermission('roles.manage') || $request->user()->hasPermission('staff.manage'), 403);
        $modules = $this->tenant->organization()->enabledModuleCodes();

        return response()->json([
            'data' => Role::forOrganization($this->tenant->id())->with('permissions:id,code')->withCount('users')->get()
                ->map(fn ($r) => [...$r->only(['id', 'code', 'name', 'description', 'is_system', 'users_count']), 'permissions' => $r->permissions->pluck('code')]),
            // Only permissions of enabled modules can be granted.
            'available_permissions' => Permission::where('scope', 'tenant')->whereIn('module_code', $modules)
                ->orderBy('module_code')->get(['code', 'module_code', 'name_ar', 'name_en']),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('roles.manage');
        $data = $this->validated($request);
        $this->ensureCanGrant($request, $data['permissions']);

        $role = Role::create([
            'organization_id' => $this->tenant->id(),
            'code' => $data['code'],
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'is_system' => false,
        ]);
        $role->permissions()->sync($this->permissionIds($data['permissions']));
        $this->audit->log('role.created', $role, $role->name, [], ['permissions' => $data['permissions']]);

        return response()->json(['data' => $role->load('permissions:id,code')], 201);
    }

    public function update(Request $request, Role $role): JsonResponse
    {
        $this->authorize('roles.manage');
        $this->ensureOwn($role);
        abort_if($role->code === 'org_owner', 422, 'لا يمكن تعديل صلاحيات دور مدير المؤسسة.');

        $data = $this->validated($request, $role);
        if (isset($data['permissions'])) {
            // Only what is being ADDED needs to be held by the editor.
            $this->ensureCanGrant($request, array_diff($data['permissions'], $role->permissions()->pluck('code')->all()));
        }
        $before = $role->permissions()->pluck('code')->all();
        $role->update(collect($data)->only(['name', 'description'])->all());
        if (isset($data['permissions'])) {
            $role->permissions()->sync($this->permissionIds($data['permissions']));
        }
        $this->audit->log('role.updated', $role, $role->name, ['permissions' => $before], ['permissions' => $role->permissions()->pluck('code')->all()]);

        return response()->json(['data' => $role->load('permissions:id,code')]);
    }

    public function destroy(Role $role): JsonResponse
    {
        $this->authorize('roles.manage');
        $this->ensureOwn($role);
        abort_if($role->is_system, 422, 'لا يمكن حذف الأدوار الأساسية.');
        abort_if($role->users()->exists(), 422, 'لا يمكن حذف دور مسند لموظفين.');

        $role->delete();
        $this->audit->log('role.deleted', $role, $role->name);

        return response()->json(['message' => 'تم حذف الدور.']);
    }

    /**
     * No privilege escalation: a role may only contain permissions its editor holds
     * (a branch manager cannot create a role with `branches.all` and give it to themselves).
     */
    protected function ensureCanGrant(Request $request, array $codes): void
    {
        $enabled = Permission::where('scope', 'tenant')->whereIn('code', $codes)
            ->whereIn('module_code', $this->tenant->organization()->enabledModuleCodes())->pluck('code')->all();
        $missing = array_values(array_diff($enabled, $request->user()->permissionCodes()));
        abort_if($missing !== [], 403, 'لا يمكنك منح صلاحيات لا تملكها: '.implode('، ', $missing));
    }

    /** Roles are not tenant-scoped by a global scope (platform roles share the table), so check explicitly. */
    protected function ensureOwn(Role $role): void
    {
        abort_unless($role->organization_id === $this->tenant->id(), 404);
    }

    protected function validated(Request $request, ?Role $role = null): array
    {
        $req = $role ? 'sometimes' : 'required';

        return $request->validate([
            'code' => [$role ? 'prohibited' : 'required', 'alpha_dash', 'max:50', Rule::unique('roles', 'code')->where('organization_id', $this->tenant->id())],
            'name' => [$req, 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:255'],
            'permissions' => [$req, 'array'],
            'permissions.*' => ['string', Rule::exists('permissions', 'code')->where('scope', 'tenant')],
        ]);
    }

    protected function permissionIds(array $codes)
    {
        return Permission::where('scope', 'tenant')->whereIn('code', $codes)
            ->whereIn('module_code', $this->tenant->organization()->enabledModuleCodes())->pluck('id');
    }
}
