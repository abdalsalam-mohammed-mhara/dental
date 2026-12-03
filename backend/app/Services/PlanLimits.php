<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Organization;
use App\Models\User;
use App\Support\Tenancy\OrganizationScope;
use Illuminate\Validation\ValidationException;

/** Enforces the numeric limits of the organization's current plan on the server. */
class PlanLimits
{
    public function ensureCanAddUser(Organization $org, bool $isDoctor = false): void
    {
        $plan = $org->currentSubscription?->plan;
        if (! $plan) {
            return;
        }

        $users = User::where('organization_id', $org->id)->where('user_type', User::TYPE_STAFF)->where('is_active', true)->count();
        if ($plan->max_users !== null && $users >= $plan->max_users) {
            throw ValidationException::withMessages(['plan' => "وصلت المؤسسة للحد الأقصى من المستخدمين في باقتها ({$plan->max_users})."]);
        }

        if ($isDoctor && $plan->max_doctors !== null && $this->doctorCount($org) >= $plan->max_doctors) {
            throw ValidationException::withMessages(['plan' => "وصلت المؤسسة للحد الأقصى من الأطباء في باقتها ({$plan->max_doctors})."]);
        }
    }

    public function ensureCanAddBranch(Organization $org): void
    {
        $plan = $org->currentSubscription?->plan;
        if ($plan?->max_branches !== null && Branch::withoutGlobalScope(OrganizationScope::class)->where('organization_id', $org->id)->count() >= $plan->max_branches) {
            throw ValidationException::withMessages(['plan' => "وصلت المؤسسة للحد الأقصى من الفروع في باقتها ({$plan->max_branches})."]);
        }
    }

    public function doctorCount(Organization $org): int
    {
        return User::where('organization_id', $org->id)
            ->where('user_type', User::TYPE_STAFF)
            ->where('is_active', true)
            ->whereHas('roles', fn ($q) => $q->where('code', 'doctor'))
            ->count();
    }
}
