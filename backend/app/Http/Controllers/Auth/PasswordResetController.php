<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;
use Throwable;

/** Forgotten password: a one-time link by email (valid one hour), then a new password. Public, rate limited. */
class PasswordResetController extends Controller
{
    /** The answer never tells whether the email has an account. */
    public function send(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email']]);
        try {
            // Disabled accounts stay disabled: only their administrator can bring them back.
            Password::broker()->sendResetLink(['email' => $data['email'], 'is_active' => true]);
        } catch (Throwable $e) {
            report($e); // mail server down: logged for the operator, same answer for the visitor
        }

        return response()->json(['message' => 'إذا كان البريد مسجلاً لدينا فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة.']);
    }

    public function reset(Request $request, AuditLogger $audit): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:200'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'max:100', 'confirmed'],
        ]);
        if (User::where('email', $data['email'])->value('user_type') === User::TYPE_PLATFORM) {
            $request->validate(['password' => ['min:12']]);
        }

        $status = Password::broker()->reset([...$data, 'is_active' => true], function (User $user, string $password) use ($audit) {
            $user->forceFill(['password' => $password])->save();
            $user->tokens()->delete();
            $audit->log('user.password_reset', $user, $user->email, [], [], $user->organization_id);
        });
        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => 'الرابط غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.']);
        }

        return response()->json(['message' => 'تم تعيين كلمة المرور الجديدة. سجّل الدخول بها.']);
    }
}
