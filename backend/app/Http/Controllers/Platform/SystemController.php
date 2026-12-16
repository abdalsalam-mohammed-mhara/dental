<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Models\ErrorReport;
use App\Services\BackupService;
use App\Services\ErrorRecorder;
use App\Services\Messenger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/** Is the server healthy? Backups, scheduler, messaging and the latest errors. */
class SystemController extends Controller
{
    public const HEARTBEAT = 'scheduler:last-run';

    public function index(BackupService $backup, Messenger $messenger): JsonResponse
    {
        $this->authorize('platform.audit.view');
        $beat = Cache::get(self::HEARTBEAT);

        return response()->json(['data' => [
            'backup' => ['configured' => $backup->configured(), 'latest' => $backup->latest()],
            'scheduler' => ['last_run_at' => $beat, 'running' => $beat !== null && now()->diffInMinutes($beat, true) < 5],
            'messaging' => $messenger->ready(),
            'debug' => (bool) config('app.debug'),
            'errors' => ErrorReport::with('organization:id,name')->whereNull('resolved_at')->orderByDesc('last_seen_at')->limit(100)->get(),
        ]]);
    }

    /** It comes back by itself if it happens again. */
    public function resolve(ErrorReport $error): JsonResponse
    {
        $this->authorize('platform.audit.view');
        $error->update(['resolved_at' => now()]);

        return response()->json(['data' => $error]);
    }

    /** Any signed-in browser reports a crash here. */
    public function report(Request $request, ErrorRecorder $errors): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', 'string', 'max:140'],
            'message' => ['required', 'string', 'max:2000'],
            'location' => ['nullable', 'string', 'max:1000'],
            'path' => ['nullable', 'string', 'max:500'],
        ]);
        $errors->browser($data['type'], $data['message'], $data['location'] ?? null, $data['path'] ?? null);

        return response()->json(null, 204);
    }
}
