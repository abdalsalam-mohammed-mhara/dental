<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\TwoFactor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * The signed-in person's own security: password, two-step verification, devices.
 * The same for platform operators, staff and patients. Every change asks for the password again.
 */
class AccountController extends Controller
{
    public function __construct(protected AuditLogger $audit, protected TwoFactor $twoFactor) {}

    public function changePassword(Request $request): JsonResponse
    {
        $user = $this->confirmed($request, 'current_password');
        $data = $request->validate(['password' => ['required', 'string', 'min:'.($user->isPlatform() ? 12 : 8), 'max:100', 'confirmed', 'different:current_password']]);

        $user->forceFill(['password' => $data['password']])->save();
        $user->tokens()->where('id', '!=', $user->currentAccessToken()->id)->delete(); // sign out every other device
        $this->audit->log('user.password_changed', $user, $user->email, [], [], $user->organization_id);

        return response()->json(['message' => 'تم تغيير كلمة المرور.']);
    }

    public function twoFactor(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(['data' => [
            'enabled' => $this->twoFactor->enabled($user),
            'confirmed_at' => $user->two_factor_confirmed_at?->toIso8601String(),
            'recovery_codes_left' => count($user->two_factor_recovery_codes ?? []),
        ]]);
    }

    public function setupTwoFactor(Request $request): JsonResponse
    {
        $user = $this->confirmed($request);
        abort_if($this->twoFactor->enabled($user), 422, 'التحقق بخطوتين مفعّل بالفعل.');

        return response()->json(['data' => $this->twoFactor->setup($user)]);
    }

    public function confirmTwoFactor(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:10']]);
        $user = $request->user();
        abort_if($this->twoFactor->enabled($user), 422, 'التحقق بخطوتين مفعّل بالفعل.');
        $codes = $this->twoFactor->confirm($user, $data['code']);
        if ($codes === null) {
            throw ValidationException::withMessages(['code' => 'الرمز غير صحيح. تأكد من ضبط ساعة الهاتف وأدخل الرمز الحالي.']);
        }
        $this->audit->log('user.two_factor_enabled', $user, $user->email, [], [], $user->organization_id);

        return response()->json(['data' => ['recovery_codes' => $codes]]);
    }

    public function disableTwoFactor(Request $request): JsonResponse
    {
        $user = $this->confirmed($request);
        $this->twoFactor->disable($user);
        $this->audit->log('user.two_factor_disabled', $user, $user->email, [], [], $user->organization_id);

        return response()->json(['message' => 'تم إيقاف التحقق بخطوتين.']);
    }

    public function recoveryCodes(Request $request): JsonResponse
    {
        $user = $this->confirmed($request);
        abort_unless($this->twoFactor->enabled($user), 422, 'التحقق بخطوتين غير مفعّل.');

        return response()->json(['data' => ['recovery_codes' => $this->twoFactor->newRecoveryCodes($user)]]);
    }

    public function sessions(Request $request): JsonResponse
    {
        $current = $request->user()->currentAccessToken()->id ?? null;

        return response()->json(['data' => $request->user()->tokens()->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->orderByDesc('last_used_at')->limit(50)->get()->map(fn ($t) => [
                'id' => $t->id, 'name' => $t->name, 'current' => $t->id === $current,
                'last_used_at' => $t->last_used_at?->toIso8601String(), 'created_at' => $t->created_at?->toIso8601String(),
            ])]);
    }

    public function revokeSession(Request $request, int $id): JsonResponse
    {
        $request->user()->tokens()->whereKey($id)->firstOrFail()->delete();

        return response()->json(['message' => 'تم تسجيل الخروج من الجهاز.']);
    }

    /** The signed-in user, once the password typed now is right. */
    protected function confirmed(Request $request, string $field = 'password'): User
    {
        $data = $request->validate([$field => ['required', 'string', 'max:100']]);
        if (! Hash::check($data[$field], $request->user()->password)) {
            throw ValidationException::withMessages([$field => 'كلمة المرور الحالية غير صحيحة.']);
        }

        return $request->user();
    }
}
