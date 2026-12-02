<?php

namespace App\Support\Tenancy;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

class OrganizationScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $context = app(TenantContext::class);

        if ($context->isBypassed()) {
            return;
        }

        $column = $model->qualifyColumn('organization_id');

        if ($context->id() === null) {
            // Fail closed: no tenant => no rows.
            $builder->whereRaw('1 = 0');

            return;
        }

        $builder->where($column, $context->id());
    }
}
