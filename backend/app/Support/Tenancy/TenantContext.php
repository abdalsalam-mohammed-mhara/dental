<?php

namespace App\Support\Tenancy;

use App\Models\Organization;
use Closure;

/**
 * Holds the organization the current request acts for.
 *
 * Tenant models are FAIL-CLOSED: when no organization is set and the context is not
 * explicitly bypassed, queries on tenant models return nothing. The organization is
 * always taken from the authenticated user, never from request input.
 */
class TenantContext
{
    protected ?Organization $organization = null;

    protected bool $bypassed = false;

    public function set(?Organization $organization): void
    {
        $this->organization = $organization;
    }

    public function organization(): ?Organization
    {
        return $this->organization;
    }

    public function id(): ?int
    {
        return $this->organization?->id;
    }

    public function isBypassed(): bool
    {
        return $this->bypassed;
    }

    /**
     * Run code that legitimately works across organizations (seeders, platform
     * aggregate statistics, migrations of legacy data). Never use it to read
     * individual medical records.
     */
    public function withoutTenant(Closure $callback): mixed
    {
        $previous = $this->bypassed;
        $this->bypassed = true;

        try {
            return $callback();
        } finally {
            $this->bypassed = $previous;
        }
    }

    public function forOrganization(Organization $organization, Closure $callback): mixed
    {
        $previous = $this->organization;
        $this->organization = $organization;

        try {
            return $callback();
        } finally {
            $this->organization = $previous;
        }
    }
}
