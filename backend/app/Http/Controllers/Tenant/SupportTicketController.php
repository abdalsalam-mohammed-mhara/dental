<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Organizations open tickets to the platform team and see non-internal replies. */
class SupportTicketController extends Controller
{
    public function __construct(protected TenantContext $tenant) {}

    public function index(): JsonResponse
    {
        $this->authorize('support.create');

        return response()->json(['data' => SupportTicket::where('organization_id', $this->tenant->id())->latest('updated_at')->get()]);
    }

    public function show(SupportTicket $ticket): JsonResponse
    {
        $this->authorize('support.create');
        abort_unless($ticket->organization_id === $this->tenant->id(), 404);

        return response()->json(['data' => $ticket->load(['replies' => fn ($q) => $q->where('is_internal', false)->with('user:id,name,user_type')])]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorize('support.create');
        $data = $request->validate([
            'subject' => ['required', 'string', 'max:200'],
            'category' => ['required', 'in:technical,billing,complaint,feedback'],
            'priority' => ['sometimes', 'in:low,normal,high,urgent'],
            'body' => ['required', 'string', 'max:5000'],
        ]);

        $ticket = DB::transaction(function () use ($data, $request) {
            $ticket = SupportTicket::create([
                'number' => 'T-'.now()->format('ymd').'-'.strtoupper(substr(bin2hex(random_bytes(3)), 0, 5)),
                'organization_id' => $this->tenant->id(),
                'opened_by' => $request->user()->id,
                'subject' => $data['subject'],
                'category' => $data['category'],
                'priority' => $data['priority'] ?? 'normal',
                'status' => 'open',
            ]);
            $ticket->replies()->create(['user_id' => $request->user()->id, 'body' => $data['body']]);

            return $ticket;
        });

        return response()->json(['data' => $ticket], 201);
    }

    public function reply(Request $request, SupportTicket $ticket): JsonResponse
    {
        $this->authorize('support.create');
        abort_unless($ticket->organization_id === $this->tenant->id(), 404);
        $data = $request->validate(['body' => ['required', 'string', 'max:5000']]);

        $reply = $ticket->replies()->create(['user_id' => $request->user()->id, 'body' => $data['body']]);
        $ticket->update(['status' => in_array($ticket->status, ['resolved', 'closed', 'waiting'], true) ? 'open' : $ticket->status, 'closed_at' => null]);

        return response()->json(['data' => $reply], 201);
    }
}
