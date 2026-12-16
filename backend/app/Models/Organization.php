<?php

namespace App\Models;

use App\Support\Tenancy\OrganizationScope;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

class Organization extends Model
{
    use SoftDeletes;

    public const STATUS_ACTIVE = 'active';

    public const STATUS_SUSPENDED = 'suspended';

    protected $fillable = [
        'organization_type_id', 'name', 'slug', 'email', 'phone', 'country', 'city', 'address',
        'logo_path', 'locale', 'timezone', 'currency', 'settings',
    ];

    /** Optional features are off until the organization turns them on. */
    public const SETTING_DEFAULTS = [
        'phone_country_code' => '218',
        'reminders' => ['enabled' => false, 'channels' => [], 'hours_before' => [24], 'template' => null],
        'online_booking' => ['enabled' => false, 'min_notice_hours' => 3, 'max_days_ahead' => 30, 'max_open' => 2],
        'tax' => ['enabled' => false, 'rate' => 0, 'name' => 'ضريبة القيمة المضافة', 'applies_to' => 'all'],
    ];

    /** @var list<string>|null */
    protected ?array $moduleCodeCache = null;

    public function setting(string $key): mixed
    {
        $default = self::SETTING_DEFAULTS[$key] ?? null;
        $value = $this->settings[$key] ?? null;

        return is_array($default) ? array_replace($default, $value ?? []) : $value ?? $default;
    }

    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'suspended_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Organization $org) {
            $org->uuid ??= (string) Str::uuid();
        });
    }

    public function type(): BelongsTo
    {
        return $this->belongsTo(OrganizationType::class, 'organization_type_id');
    }

    public function modules(): BelongsToMany
    {
        return $this->belongsToMany(Module::class)->withPivot('is_enabled');
    }

    public function branches(): HasMany
    {
        // The relation itself constrains organization_id, so the fail-closed tenant scope is not needed.
        return $this->hasMany(Branch::class)->withoutGlobalScope(OrganizationScope::class);
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(SubscriptionPayment::class);
    }

    /** The subscription with the latest end date among non-cancelled ones. */
    public function currentSubscription(): HasOne
    {
        return $this->hasOne(Subscription::class)->ofMany(
            ['ends_at' => 'max', 'id' => 'max'],
            fn ($q) => $q->where('status', '!=', Subscription::STATUS_CANCELLED),
        );
    }

    public function isSuspended(): bool
    {
        return $this->status === self::STATUS_SUSPENDED;
    }

    public function hasValidSubscription(): bool
    {
        $sub = $this->currentSubscription;

        return $sub !== null && $sub->starts_at->lessThanOrEqualTo(now()) && $sub->ends_at->isFuture();
    }

    /** @return list<string> */
    public function enabledModuleCodes(): array
    {
        if ($this->moduleCodeCache !== null) {
            return $this->moduleCodeCache;
        }

        $core = Module::where('is_core', true)->pluck('code')->all();
        $enabled = $this->modules()->wherePivot('is_enabled', true)->pluck('code')->all();

        return $this->moduleCodeCache = array_values(array_unique([...$core, ...$enabled]));
    }

    public function hasModule(string $code): bool
    {
        return in_array($code, $this->enabledModuleCodes(), true);
    }

    public function flushModuleCache(): void
    {
        $this->moduleCodeCache = null;
    }
}
