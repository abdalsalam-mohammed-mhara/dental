<?php

namespace App\Models\Concerns;

use App\Models\Organization;
use App\Support\Tenancy\OrganizationScope;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * Apply to every model whose table has an organization_id column.
 * - Adds the fail-closed OrganizationScope.
 * - Fills organization_id from the tenant context on create and forbids
 *   writing a record into another organization.
 */
trait BelongsToOrganization
{
    public static function bootBelongsToOrganization(): void
    {
        static::addGlobalScope(new OrganizationScope);

        static::creating(function ($model) {
            $context = app(TenantContext::class);
            $tenantId = $context->id();

            if ($model->organization_id === null) {
                if ($tenantId === null) {
                    throw new LogicException('Cannot create '.static::class.' without an organization.');
                }
                $model->organization_id = $tenantId;
            } elseif ($tenantId !== null && (int) $model->organization_id !== $tenantId && ! $context->isBypassed()) {
                throw new LogicException('Cross-organization write blocked for '.static::class.'.');
            }
        });

        static::updating(function ($model) {
            if ($model->isDirty('organization_id')) {
                throw new LogicException('organization_id is immutable on '.static::class.'.');
            }
        });
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }
}
