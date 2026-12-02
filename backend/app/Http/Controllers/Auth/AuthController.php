<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\LoginActivity;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function __construct(protected AuditLogger $audit) {}

    /**
     * Issues a Sanctum token. Works the same for the web app and future Flutter apps
     * (device_name identifies the token so a user can revoke one device).
     */
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $user = User::where('email', $data['email'])->first();
        $ok = $user && Hash::check($data['password'], $user->password);

        LoginActivity::create([
            'user_id' => $user?->id,
            'email' => $data['email'],
            'successful' => $ok && $user->is_active,
            'ip_address' => $request->ip(),
            'user_agent' => substr((string) $request->userAgent(), 0, 255),
        ]);

        if (! $ok) {
            throw ValidationException::withMessages(['email' => 'البريد الإلكتروني أو كلمة المرور غير صحيحة.']);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages(['email' => 'هذا الحساب معطل. تواصل مع مدير النظام.']);
        }

        $user->forceFill(['last_login_at' => now()])->save();
        $token = $user->createToken($data['device_name'] ?? 'web', ['*'], now()->addDays(30));

        return response()->json([
            'token' => $token->plainTextToken,
            'token_type' => 'Bearer',
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => new UserResource($user->load('roles', 'organization.type', 'branch')),
            'context' => $this->context($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json(['message' => 'تم تسجيل الخروج.']);
    }

    /** Everything the frontend needs to build its menu: modules, permissions, organization type. */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load('roles', 'organization.type', 'organization.currentSubscription.plan', 'branch');

        return response()->json([
            'user' => new UserResource($user),
            'context' => $this->context($user),
        ]);
    }

    protected function context(User $user): array
    {
        $org = $user->organization;

        return [
            'account_type' => $user->user_type,
            'permissions' => $user->permissionCodes(),
            'modules' => $org?->enabledModuleCodes() ?? [],
            'organization' => $org ? [
                'id' => $org->id,
                'name' => $org->name,
                'type' => $org->type?->code,
                'status' => $org->status,
                'locale' => $org->locale,
                'currency' => $org->currency,
                'timezone' => $org->timezone,
                'subscription_valid' => $org->hasValidSubscription(),
                'subscription_ends_at' => $org->currentSubscription?->ends_at?->toIso8601String(),
            ] : null,
        ];
    }
}
