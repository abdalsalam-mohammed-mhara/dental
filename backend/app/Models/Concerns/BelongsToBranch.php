<?php

namespace App\Models\Concerns;

use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\BranchScope;

/**
 * Apply to tenant models that belong to one branch (branch_id column).
 * - Reads are limited to the request's branches (BranchScope).
 * - New records without a branch get the selected/home branch.
 * - Writing a record into a branch the user is not assigned to is refused (403).
 *
 * Set `protected bool $sharedWithoutBranch = true` on models where branch_id NULL means
 * "shared by the whole organization".
 */
trait BelongsToBranch
{
    public static function bootBelongsToBranch(): void
    {
        static::addGlobalScope(new BranchScope);

        static::creating(function ($model) {
            $context = app(BranchContext::class);
            if ($model->branch_id === null && (! $model->sharedWhenBranchless() || ! $context->isUnrestricted())) {
                $model->branch_id = $context->defaultBranchId();
            }
            static::ensureBranchAllowed($model);
        });

        static::updating(function ($model) {
            if ($model->isDirty('branch_id')) {
                static::ensureBranchAllowed($model);
            }
        });
    }

    protected static function ensureBranchAllowed($model): void
    {
        $branchId = $model->branch_id === null ? null : (int) $model->branch_id;
        abort_unless(app(BranchContext::class)->allows($branchId), 403, 'لا تملك صلاحية العمل على هذا الفرع.');
    }

    public function sharedWhenBranchless(): bool
    {
        return property_exists($this, 'sharedWithoutBranch') && $this->sharedWithoutBranch;
    }
}
