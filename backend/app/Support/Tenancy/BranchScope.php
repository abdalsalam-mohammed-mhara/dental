<?php

namespace App\Support\Tenancy;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

/**
 * Limits branch-owned records to the branches of the current staff request.
 * Models that are organization-wide when branch_id is NULL (cash accounts, wards) keep
 * those shared rows visible.
 */
class BranchScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $ids = app(BranchContext::class)->visibleIds();
        if ($ids === null) {
            return;
        }

        $column = $model->qualifyColumn('branch_id');

        if ($model->sharedWhenBranchless()) {
            $builder->where(fn ($q) => $q->whereIn($column, $ids)->orWhereNull($column));
        } else {
            $builder->whereIn($column, $ids);
        }
    }
}
