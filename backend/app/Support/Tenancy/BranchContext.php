<?php

namespace App\Support\Tenancy;

/**
 * The branches the current staff request may see and write to.
 *
 * Set by ResolveTenant for staff only. The app works inside ONE branch at a time (`current`),
 * chosen among the user's branches (branch_user, or every branch with `branches.all`).
 * Everything branch-owned — reads, writes, dashboard, reports, stock — follows that branch.
 *
 * Inactive (patients, platform, console, queue): no branch filter. Organization isolation
 * still applies through OrganizationScope.
 */
class BranchContext
{
    protected bool $active = false;

    protected bool $unrestricted = false;

    /** @var list<int> */
    protected array $accessible = [];

    protected ?int $current = null;

    protected ?int $home = null;

    /** @param list<int> $accessible */
    public function set(array $accessible, bool $unrestricted, ?int $current, ?int $home): void
    {
        $this->active = true;
        $this->accessible = array_values(array_map('intval', $accessible));
        $this->unrestricted = $unrestricted;
        $this->current = $current;
        $this->home = $home;
    }

    public function clear(): void
    {
        $this->active = false;
        $this->unrestricted = false;
        $this->accessible = [];
        $this->current = null;
        $this->home = null;
    }

    public function isActive(): bool
    {
        return $this->active;
    }

    /** May see every branch (org owner or a role holding `branches.all`). */
    public function isUnrestricted(): bool
    {
        return $this->active && $this->unrestricted;
    }

    public function current(): ?int
    {
        return $this->current;
    }

    /** @return list<int> */
    public function accessibleIds(): array
    {
        return $this->accessible;
    }

    /**
     * Branch ids read queries are limited to; null = no branch filter.
     *
     * @return list<int>|null
     */
    public function visibleIds(): ?array
    {
        if (! $this->active) {
            return null;
        }
        if ($this->current !== null) {
            return [$this->current];
        }

        return $this->unrestricted ? null : $this->accessible;
    }

    /** Whether a record may be written into this branch. */
    public function allows(?int $branchId): bool
    {
        if (! $this->active || $this->unrestricted) {
            return true;
        }

        return $branchId !== null && in_array($branchId, $this->accessible, true);
    }

    /** Branch for new records that did not name one: selected branch, then home branch, then the first allowed one. */
    public function defaultBranchId(): ?int
    {
        if (! $this->active) {
            return null;
        }
        if ($this->current !== null) {
            return $this->current;
        }
        if ($this->home !== null && ($this->unrestricted || in_array($this->home, $this->accessible, true))) {
            return $this->home;
        }

        return $this->accessible[0] ?? null;
    }
}
