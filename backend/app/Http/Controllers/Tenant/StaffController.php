<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\PlanLimits;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/**
 * Staff accounts. Branches: a staff member works in one or more branches (branch_user);
 * branch_id is their default branch. Someone WITHOUT `branches.all` (e.g. a branch manager
 * holding staff.manage) only sees and manages staff of their own branches, can only assign
 * those branches, and can only give roles whose permissions they hold themselves.
 */
class StaffController extends Controller
{
    use ListsResources;

    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant, protected BranchContext $branches) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $this->authorize('staff.view');
        $query = User::where('organization_id', $this->tenant->id())->where('user_type', User::TYPE_STAFF)->with(['roles:id,code,name', 'branch:id,name', 'branches:id,name']);
        if (($ids = $this->branches->visibleIds()) !== null) {
            $query->whereHas('branches', fn ($q) => $q->whereIn('branches.id', $ids));
        }
        if ($role = $request->query('role')) {
            $query->whereHas('roles', fn ($q) => $q->where('code', $role));
        }

        return UserResource::collection($this->paginateList($request, $query, ['name', 'email', 'phone', 'username'], ['branch_id', 'is_active'], ['name', 'created_at', 'last_login_at']));
    }

    public function store(Request $request, PlanLimits $limits): UserResource
    {
        $this->authorize('staff.manage');
        $data = $this->validated($request);
        $roles = $this->ownRoles($data['roles']);
        $this->ensureCanGrantRoles($request, $roles);
        [$branchIds, $homeId] = $this->branchAssignment($data, []);
        $limits->ensureCanAddUser($this->tenant->organization(), $roles->contains('code', 'doctor'));

        $user = DB::transaction(function () use ($data, $roles, $branchIds, $homeId) {
            $user = new User(collect($data)->only(['name', 'email', 'username', 'phone', 'password', 'locale', 'commission_rate'])->all());
            $user->branch_id = $homeId;
            $user->user_type = User::TYPE_STAFF;
            $user->organization_id = $this->tenant->id();
            $user->save();
            $user->roles()->sync($roles->pluck('id'));
            $user->branches()->sync($branchIds);

            return $user;
        });
        $this->audit->log('staff.created', $user, $user->email, [], ['roles' => $roles->pluck('code')->all(), 'branches' => $branchIds]);

        return new UserResource($user->load('roles', 'branch', 'branches'));
    }

    public function update(Request $request, User $staff, PlanLimits $limits): UserResource
    {
        $this->authorize('staff.manage');
        $this->ensureOwn($staff);
        $this->ensureManageable($staff);
        $data = $this->validated($request, $staff);
        $original = $staff->getAttributes();
        $beforeRoles = $staff->roles()->pluck('code')->all();
        $beforeBranches = $staff->branches()->pluck('branches.id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $branchChange = array_key_exists('branch_ids', $data) || array_key_exists('branch_id', $data)
            ? $this->branchAssignment($data, $beforeBranches, $staff->branch_id)
            : null;

        if (isset($data['roles'])) {
            $roles = $this->ownRoles($data['roles']);
            $this->ensureCanGrantRoles($request, $roles->reject(fn ($r) => in_array($r->code, $beforeRoles, true)));
            abort_if($staff->is($request->user()) && in_array('org_owner', $beforeRoles, true) && ! $roles->contains('code', 'org_owner'), 422, 'لا يمكنك إزالة دور مدير المؤسسة من نفسك.');
            if ($roles->contains('code', 'doctor') && ! in_array('doctor', $beforeRoles, true)) {
                $limits->ensureCanAddUser($this->tenant->organization(), true);
            }
        }

        DB::transaction(function () use ($staff, $data, $branchChange) {
            $staff->fill(collect($data)->only(['name', 'email', 'username', 'phone', 'password', 'locale', 'commission_rate'])->filter(fn ($v, $k) => $k !== 'password' || $v)->all());
            if ($branchChange) {
                $staff->branch_id = $branchChange[1];
                $staff->branches()->sync($branchChange[0]);
            }
            if (array_key_exists('is_active', $data)) {
                $staff->is_active = $data['is_active'];
            }
            $staff->save();
            if (isset($data['roles'])) {
                $staff->roles()->sync($this->ownRoles($data['roles'])->pluck('id'));
            }
            if ($staff->wasChanged('is_active') && ! $staff->is_active) {
                $staff->tokens()->delete();
            }
        });

        $this->audit->logChanges('staff.updated', $staff, $original);
        if (isset($data['roles'])) {
            $this->audit->log('staff.roles_changed', $staff, null, ['roles' => $beforeRoles], ['roles' => $staff->roles()->pluck('code')->all()]);
        }
        if ($branchChange && $branchChange[0] !== $beforeBranches) {
            $this->audit->log('staff.branches_changed', $staff, null, ['branches' => $beforeBranches], ['branches' => $branchChange[0]]);
        }

        return new UserResource($staff->load('roles', 'branch', 'branches'));
    }

    protected function ensureOwn(User $user): void
    {
        abort_unless($user->organization_id === $this->tenant->id() && $user->isStaff(), 404);
    }

    /** Without `branches.all`: only staff of your own branches, and never someone who has all branches. */
    protected function ensureManageable(User $staff): void
    {
        if ($this->branches->isUnrestricted()) {
            return;
        }
        $shared = $staff->branches()->whereIn('branches.id', $this->branches->accessibleIds())->exists();
        abort_unless($shared, 404);
        abort_if($staff->hasAllBranches(), 403, 'لا يمكنك تعديل حساب يملك صلاحية كل الفروع.');
    }

    /**
     * Final branch list + default branch.
     * A restricted editor may only add/remove THEIR branches; assignments in other branches are kept.
     *
     * @param  list<int>  $current
     * @return array{0: list<int>, 1: int}
     */
    protected function branchAssignment(array $data, array $current, ?int $currentHome = null): array
    {
        $requested = array_key_exists('branch_ids', $data)
            ? array_map('intval', $data['branch_ids'] ?? [])
            : ($current ?: []);
        // An explicitly chosen default branch is always assigned; an old default that was removed is replaced.
        $home = isset($data['branch_id']) ? (int) $data['branch_id'] : $currentHome;
        if (isset($data['branch_id']) && ! in_array($home, $requested, true)) {
            $requested[] = $home;
        }
        if ($requested === []) {
            $default = $this->branches->defaultBranchId();
            abort_if($default === null, 422, 'اختر فرعاً واحداً على الأقل للموظف.');
            $requested = [$default];
        }

        if (! $this->branches->isUnrestricted()) {
            $mine = $this->branches->accessibleIds();
            $added = array_diff($requested, $current);
            abort_if(array_diff($added, $mine) !== [], 403, 'لا يمكنك إسناد فروع خارج فروعك.');
            $requested = array_merge(array_intersect($requested, $mine), array_diff($current, $mine));
        }

        $requested = array_values(array_unique($requested));
        sort($requested);
        if ($home === null || ! in_array($home, $requested, true)) {
            $home = $requested[0];
        }

        return [$requested, $home];
    }

    /** No privilege escalation through roles: every (enabled) permission of the roles must be held by the editor. */
    protected function ensureCanGrantRoles(Request $request, $roles): void
    {
        if ($roles->isEmpty()) {
            return;
        }
        $granted = Permission::where('scope', 'tenant')
            ->whereIn('module_code', $this->tenant->organization()->enabledModuleCodes())
            ->whereIn('id', fn ($q) => $q->select('permission_id')->from('permission_role')->whereIn('role_id', $roles->pluck('id')))
            ->pluck('code')->all();
        $missing = array_diff($granted, $request->user()->permissionCodes());
        abort_if($missing !== [], 403, 'لا يمكنك إسناد دور يحتوي صلاحيات لا تملكها.');
    }

    protected function ownRoles(array $codes)
    {
        $roles = Role::forOrganization($this->tenant->id())->whereIn('code', $codes)->get();
        abort_if($roles->count() !== count(array_unique($codes)), 422, 'دور غير موجود في مؤسستك.');

        return $roles;
    }

    protected function validated(Request $request, ?User $user = null): array
    {
        $req = $user ? 'sometimes' : 'required';
        $orgId = $this->tenant->id();

        return $request->validate([
            'name' => [$req, 'string', 'max:120'],
            'email' => [$req, 'email', 'max:150', Rule::unique('users', 'email')->ignore($user?->id)],
            'username' => ['nullable', 'alpha_dash', 'max:60', Rule::unique('users', 'username')->where('organization_id', $orgId)->ignore($user?->id)],
            'phone' => ['nullable', 'string', 'max:30'],
            'password' => [$user ? 'nullable' : 'required', 'string', Password::min(8)->letters()->numbers()],
            'branch_id' => ['nullable', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'branch_ids' => ['sometimes', 'array'],
            'branch_ids.*' => ['integer', 'distinct', Rule::exists('branches', 'id')->where('organization_id', $orgId)->whereNull('deleted_at')],
            'locale' => ['nullable', 'in:ar,en'],
            'commission_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
            'roles' => [$req, 'array', 'min:1'],
            'roles.*' => ['string'],
        ]);
    }
}
