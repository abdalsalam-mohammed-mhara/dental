<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\PlanLimits;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class StaffController extends Controller
{
    use ListsResources;

    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $this->authorize('staff.view');
        $query = User::where('organization_id', $this->tenant->id())->where('user_type', User::TYPE_STAFF)->with(['roles:id,code,name', 'branch:id,name']);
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
        $limits->ensureCanAddUser($this->tenant->organization(), $roles->contains('code', 'doctor'));

        $user = DB::transaction(function () use ($data, $roles) {
            $user = new User(collect($data)->only(['name', 'email', 'username', 'phone', 'password', 'branch_id', 'locale', 'commission_rate'])->all());
            $user->user_type = User::TYPE_STAFF;
            $user->organization_id = $this->tenant->id();
            $user->save();
            $user->roles()->sync($roles->pluck('id'));

            return $user;
        });
        $this->audit->log('staff.created', $user, $user->email, [], ['roles' => $roles->pluck('code')->all()]);

        return new UserResource($user->load('roles', 'branch'));
    }

    public function update(Request $request, User $staff, PlanLimits $limits): UserResource
    {
        $this->authorize('staff.manage');
        $this->ensureOwn($staff);
        $data = $this->validated($request, $staff);
        $original = $staff->getAttributes();
        $beforeRoles = $staff->roles()->pluck('code')->all();

        if (isset($data['roles'])) {
            $roles = $this->ownRoles($data['roles']);
            abort_if($staff->is($request->user()) && in_array('org_owner', $beforeRoles, true) && ! $roles->contains('code', 'org_owner'), 422, 'لا يمكنك إزالة دور مدير المؤسسة من نفسك.');
            if ($roles->contains('code', 'doctor') && ! in_array('doctor', $beforeRoles, true)) {
                $limits->ensureCanAddUser($this->tenant->organization(), true);
            }
        }

        DB::transaction(function () use ($staff, $data) {
            $staff->fill(collect($data)->only(['name', 'email', 'username', 'phone', 'password', 'branch_id', 'locale', 'commission_rate'])->filter(fn ($v, $k) => $k !== 'password' || $v)->all());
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

        return new UserResource($staff->load('roles', 'branch'));
    }

    protected function ensureOwn(User $user): void
    {
        abort_unless($user->organization_id === $this->tenant->id() && $user->isStaff(), 404);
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
            'locale' => ['nullable', 'in:ar,en'],
            'commission_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
            'roles' => [$req, 'array', 'min:1'],
            'roles.*' => ['string'],
        ]);
    }
}
