<?php

namespace App\Models;

use App\Support\Tenancy\OrganizationScope;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Collection;
use Laravel\Sanctum\HasApiTokens;

/**
 * user_type:
 *  - platform: SaaS operator staff (super admin, support, finance). No organization.
 *  - staff:    employee of exactly one organization.
 *  - patient:  patient-app account (linked from patients.user_id).
 */
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    public const TYPE_PLATFORM = 'platform';

    public const TYPE_STAFF = 'staff';

    public const TYPE_PATIENT = 'patient';

    // user_type, organization_id and is_active are set explicitly by services, never mass-assigned.
    protected $fillable = ['name', 'email', 'username', 'phone', 'password', 'locale', 'branch_id', 'commission_rate'];

    protected $hidden = ['password', 'remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'two_factor_last_step'];

    /** @var list<string>|null */
    protected ?array $permissionCache = null;

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
            'commission_rate' => 'decimal:2',
            'two_factor_secret' => 'encrypted',
            'two_factor_recovery_codes' => 'encrypted:array',
            'two_factor_confirmed_at' => 'datetime',
        ];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class)->withoutGlobalScope(OrganizationScope::class);
    }

    /** Branches this staff member is assigned to (branch_id is the default one among them). */
    public function branches(): BelongsToMany
    {
        return $this->belongsToMany(Branch::class)->withoutGlobalScope(OrganizationScope::class)->withTimestamps();
    }

    /** Org owner (or any role with `branches.all`): every branch of the organization. */
    public function hasAllBranches(): bool
    {
        return $this->isStaff() && $this->hasPermission('branches.all');
    }

    /**
     * Branches this staff member may open: every branch for `branches.all`, otherwise the
     * ACTIVE assigned branches.
     *
     * @return Collection<int, Branch>
     */
    public function accessibleBranches()
    {
        if (! $this->isStaff() || ! $this->organization_id) {
            return collect();
        }

        $query = Branch::withoutGlobalScope(OrganizationScope::class)->where('organization_id', $this->organization_id);
        if (! $this->hasAllBranches()) {
            $query->where('is_active', true)->whereIn('id', fn ($q) => $q->select('branch_id')->from('branch_user')->where('user_id', $this->id));
        }

        return $query->orderByDesc('is_main')->orderBy('name')->get(['id', 'name', 'code', 'is_main', 'is_active']);
    }

    public function roles(): BelongsToMany
    {
        return $this->belongsToMany(Role::class);
    }

    public function isPlatform(): bool
    {
        return $this->user_type === self::TYPE_PLATFORM;
    }

    public function isStaff(): bool
    {
        return $this->user_type === self::TYPE_STAFF;
    }

    public function hasRole(string $code): bool
    {
        return $this->roles->contains('code', $code);
    }

    /** @return list<string> */
    public function permissionCodes(): array
    {
        if ($this->permissionCache !== null) {
            return $this->permissionCache;
        }

        $query = Permission::query()
            ->whereIn('id', fn ($q) => $q->select('permission_id')->from('permission_role')
                ->whereIn('role_id', fn ($q2) => $q2->select('role_id')->from('role_user')->where('user_id', $this->id)));

        if ($this->isPlatform()) {
            $query->where('scope', 'platform');
        } elseif ($this->isStaff() && $this->organization) {
            // Staff only hold tenant permissions of modules enabled for their organization.
            $query->where('scope', 'tenant')->whereIn('module_code', $this->organization->enabledModuleCodes());
        } else {
            return $this->permissionCache = [];
        }

        return $this->permissionCache = $query->pluck('code')->all();
    }

    public function hasPermission(string $code): bool
    {
        return in_array($code, $this->permissionCodes(), true);
    }

    public function flushPermissionCache(): void
    {
        $this->permissionCache = null;
        $this->unsetRelation('roles');
    }
}
