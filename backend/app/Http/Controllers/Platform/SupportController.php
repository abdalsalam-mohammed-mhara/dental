<?php

namespace App\Http\Controllers\Platform;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\SupportTicket;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SupportController extends Controller
{
    use ListsResources;

    public function index(Request $request): JsonResponse
    {
        $this->authorize('platform.support.manage');
        $query = SupportTicket::with(['organization:id,name', 'opener:id,name', 'assignee:id,name'])->withCount('replies');

        return response()->json($this->paginateList($request, $query, ['subject', 'number'], ['status', 'priority', 'category', 'assigned_to', 'organization_id'], ['created_at', 'updated_at', 'priority'], '-updated_at'));
    }

    public function show(SupportTicket $ticket): JsonResponse
    {
        $this->authorize('platform.support.manage');

        return response()->json(['data' => $ticket->load(['organization:id,name', 'opener:id,name,email', 'assignee:id,name', 'replies.user:id,name,user_type'])]);
    }

    public function update(Request $request, SupportTicket $ticket, AuditLogger $audit): JsonResponse
    {
        $this->authorize('platform.support.manage');
        $data = $request->validate([
            'status' => ['sometimes', 'in:open,in_progress,waiting,resolved,closed'],
            'priority' => ['sometimes', 'in:low,normal,high,urgent'],
            'assigned_to' => ['nullable', Rule::exists('users', 'id')->where('user_type', User::TYPE_PLATFORM)],
        ]);
        $original = $ticket->getAttributes();
        if (isset($data['status'])) {
            $data['closed_at'] = in_array($data['status'], ['resolved', 'closed'], true) ? now() : null;
        }
        $ticket->update($data);
        $audit->logChanges('support_ticket.updated', $ticket, $original);

        return response()->json(['data' => $ticket]);
    }

    public function reply(Request $request, SupportTicket $ticket): JsonResponse
    {
        $this->authorize('platform.support.manage');
        $data = $request->validate(['body' => ['required', 'string', 'max:5000'], 'is_internal' => ['sometimes', 'boolean']]);

        $reply = $ticket->replies()->create($data + ['user_id' => $request->user()->id]);
        if ($ticket->status === 'open') {
            $ticket->update(['status' => 'in_progress']);
        } else {
            $ticket->touch();
        }

        return response()->json(['data' => $reply], 201);
    }

    public function auditLogs(Request $request): JsonResponse
    {
        $this->authorize('platform.audit.view');
        $query = AuditLog::with(['user:id,name,email,user_type', 'organization:id,name']);

        if ($from = $request->query('from')) {
            $query->where('created_at', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $query->where('created_at', '<=', $to);
        }

        $page = $this->paginateList($request, $query, ['action', 'description'], ['action', 'user_id', 'organization_id', 'auditable_type'], ['created_at'], '-created_at');
        // The operator sees that a clinic's record was touched, never what the clinic wrote about its patients.
        $page->getCollection()->transform(fn (AuditLog $log) => $log->organization_id && ! str_starts_with($log->action, 'organization.')
            ? $log->setAttribute('old_values', null)->setAttribute('new_values', null) : $log);

        return response()->json($page);
    }
}
