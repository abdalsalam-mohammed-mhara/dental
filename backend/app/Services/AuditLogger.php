<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Organization;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Model;

class AuditLogger
{
    /** Fields never written to the audit trail. */
    protected const REDACTED = ['password', 'remember_token'];

    public function log(
        string $action,
        ?Model $subject = null,
        ?string $description = null,
        array $old = [],
        array $new = [],
        ?int $organizationId = null,
    ): AuditLog {
        $request = request();

        return AuditLog::create([
            'user_id' => $request?->user()?->id,
            'organization_id' => $organizationId ?? app(TenantContext::class)->id() ?? $this->guessOrganization($subject),
            'action' => $action,
            'auditable_type' => $subject?->getMorphClass(),
            'auditable_id' => $subject?->getKey(),
            'description' => $description,
            'old_values' => $this->clean($old) ?: null,
            'new_values' => $this->clean($new) ?: null,
            'ip_address' => $request?->ip(),
            'user_agent' => substr((string) $request?->userAgent(), 0, 255) ?: null,
        ]);
    }

    /** Log an update with only the attributes that actually changed. */
    public function logChanges(string $action, Model $subject, array $original, ?string $description = null, ?int $organizationId = null): void
    {
        $changes = $subject->getChanges();
        unset($changes['updated_at']);
        if ($changes === []) {
            return;
        }

        $this->log($action, $subject, $description, array_intersect_key($original, $changes), $changes, $organizationId);
    }

    protected function clean(array $values): array
    {
        return array_diff_key($values, array_flip(self::REDACTED));
    }

    protected function guessOrganization(?Model $subject): ?int
    {
        if ($subject === null) {
            return null;
        }
        if ($subject instanceof Organization) {
            return $subject->id;
        }

        return $subject->getAttribute('organization_id');
    }
}
