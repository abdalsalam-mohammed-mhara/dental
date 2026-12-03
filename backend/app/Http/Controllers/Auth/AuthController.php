<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Tenant\SettingsController;
use App\Http\Resources\UserResource;
use App\Models\LoginActivity;
use App\Models\Organization;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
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

    // ---------------- Patient portal activation (public, one-time link) ----------------

    protected function portalInviteRow(string $token): ?object
    {
        return DB::table('portal_invites')->where('token_hash', hash('sha256', $token))
            ->whereNull('used_at')->where('expires_at', '>', now())->first();
    }

    /** What the activation page shows before the patient picks a password. */
    public function portalInvite(Request $request): JsonResponse
    {
        $data = $request->validate(['token' => ['required', 'string', 'max:100']]);
        $invite = $this->portalInviteRow($data['token']);
        $user = $invite ? User::where('user_type', User::TYPE_PATIENT)->find($invite->user_id) : null;
        abort_unless($user, 404, 'رابط التفعيل غير صالح أو منتهي الصلاحية. اطلب رابطاً جديداً من العيادة.');

        return response()->json(['data' => [
            'name' => $user->name,
            'email' => $user->email,
            'organization' => Organization::whereKey($user->organization_id)->value('name'),
            'expires_at' => Carbon::parse($invite->expires_at)->toIso8601String(),
        ]]);
    }

    /** The patient chooses a password; the link is consumed and the patient is signed in. */
    public function portalActivate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:100'],
            'password' => ['required', 'string', 'min:8', 'max:100', 'confirmed'],
        ]);

        $user = DB::transaction(function () use ($data) {
            $invite = DB::table('portal_invites')->where('token_hash', hash('sha256', $data['token']))->lockForUpdate()->first();
            if (! $invite || $invite->used_at || now()->greaterThan($invite->expires_at)) {
                throw ValidationException::withMessages(['token' => 'رابط التفعيل غير صالح أو منتهي الصلاحية. اطلب رابطاً جديداً من العيادة.']);
            }
            $user = User::where('user_type', User::TYPE_PATIENT)->findOrFail($invite->user_id);
            DB::table('portal_invites')->where('id', $invite->id)->update(['used_at' => now(), 'updated_at' => now()]);
            $user->tokens()->delete();
            $user->forceFill(['password' => $data['password'], 'is_active' => true, 'email_verified_at' => $user->email_verified_at ?? now(), 'last_login_at' => now()])->save();

            return $user;
        });
        $this->audit->log('patient.portal_activated', $user, $user->email, [], [], $user->organization_id);

        $token = $user->createToken('portal', ['*'], now()->addDays(30));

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
            // Branch switcher: the branches this user may open (all of them for `branches.all`).
            'all_branches' => $user->hasAllBranches(),
            'branches' => $user->isStaff()
                ? $user->accessibleBranches()->map(fn ($b) => ['id' => $b->id, 'name' => $b->name, 'code' => $b->code, 'is_main' => (bool) $b->is_main, 'is_active' => (bool) $b->is_active])->values()
                : [],
            'home_branch_id' => $user->isStaff() ? $user->branch_id : null,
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
                'logo_url' => SettingsController::logoUrl($org),
                'phone' => $org->phone,
                'address' => trim(implode('، ', array_filter([$org->city, $org->address]))) ?: null,
                'invoice_footer' => $org->settings['invoice_footer'] ?? null,
                'tax_number' => $org->settings['tax_number'] ?? null,
            ] : null,
        ];
    }
}
