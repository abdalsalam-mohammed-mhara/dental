<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\StaffNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The signed-in staff member's own notifications (the header bell). */
class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $mine = StaffNotification::where('user_id', $request->user()->id);

        return response()->json([
            'data' => (clone $mine)->latest('id')->limit(30)->get(),
            'unread' => (clone $mine)->whereNull('read_at')->count(),
        ]);
    }

    public function read(Request $request, int $id): JsonResponse
    {
        StaffNotification::where('user_id', $request->user()->id)->whereKey($id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['message' => 'ok']);
    }

    public function readAll(Request $request): JsonResponse
    {
        StaffNotification::where('user_id', $request->user()->id)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['message' => 'ok']);
    }
}
