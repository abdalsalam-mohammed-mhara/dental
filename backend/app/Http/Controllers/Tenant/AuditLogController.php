<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Patient;
use App\Services\RecordAccessLog;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The organization's own activity log (audit.view). Audit rows have no tenant scope, so every query names the organization. */
class AuditLogController extends Controller
{
    use ListsResources;

    protected const ACCESS = [RecordAccessLog::FILE, RecordAccessLog::CLINICAL];

    public function __construct(protected TenantContext $tenant) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('audit.view');
        $query = AuditLog::with('user:id,name,email')->where('organization_id', $this->tenant->id());
        // Opening files is frequent: it has its own view instead of filling the list of changes.
        $request->query('kind') === 'access' ? $query->whereIn('action', self::ACCESS) : $query->whereNotIn('action', self::ACCESS);
        $this->whereLocalDateRange($request, $query, 'created_at');

        return response()->json($this->paginateList($request, $query, ['action', 'description'], ['action', 'user_id'], ['created_at'], '-created_at'));
    }

    /** Who opened or changed one patient's file. */
    public function patient(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('audit.view');
        $query = AuditLog::with('user:id,name')->where('organization_id', $this->tenant->id())
            ->where('auditable_type', $patient->getMorphClass())->where('auditable_id', $patient->id)
            ->select(['id', 'user_id', 'action', 'description', 'ip_address', 'created_at']);

        return response()->json($this->paginateList($request, $query, [], ['action', 'user_id'], ['created_at'], '-created_at'));
    }
}
