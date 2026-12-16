<?php

namespace App\Http\Controllers\Platform;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\LoginActivity;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\TwoFactor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Throwable;

/**
 * Central account management across the platform. Passwords are never set or shown by
 * the super admin for organization accounts: a reset link is emailed to the owner of the account.
 */
class UserController extends Controller
{
    use ListsResources;

    public function __construct(protected AuditLogger $audit) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $this->authorize('platform.users.manage');
        $query = User::where('user_type', '!=', User::TYPE_PATIENT)->with(['organization:id,name', 'roles:id,code,name']);

        if ($role = $request->query('role')) {
            $query->whereHas('roles', fn ($q) => $q->where('code', $role));
        }

        return UserResource::collection($this->paginateList(
            $request, $query,
            searchable: ['name', 'email', 'phone', 'username'],
            filterable: ['user_type', 'organization_id', 'is_active'],
            sortable: ['name', 'created_at', 'last_login_at'],
        ));
    }

    /** Create another platform operator (support / finance / super admin). */
    public function storePlatformUser(Request $request): UserResource
    {
        $this->authorize('platform.users.manage');
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => ['required', PasswordRule::min(12)->letters()->numbers()->symbols()],
            'role' => ['required', 'exists:roles,code,organization_id,NULL'],
        ]);

        $user = new User(collect($data)->only(['name', 'email', 'password'])->all());
        $user->user_type = User::TYPE_PLATFORM;
        $user->save();
        $user->roles()->attach(Role::platform()->where('code', $data['role'])->value('id'));
        $this->audit->log('platform_user.created', $user, $user->email, [], ['role' => $data['role']]);

        return new UserResource($user->load('roles'));
    }

    public function setActive(Request $request, User $user): UserResource
    {
        $this->authorize('platform.users.manage');
        $data = $request->validate(['is_active' => ['required', 'boolean']]);
        abort_if($user->is($request->user()) && ! $data['is_active'], 422, 'لا يمكنك تعطيل حسابك الحالي.');

        $user->forceFill(['is_active' => $data['is_active']])->save();
        if (! $data['is_active']) {
            $user->tokens()->delete(); // force logout everywhere
        }
        $this->audit->log($data['is_active'] ? 'user.enabled' : 'user.disabled', $user, $user->email, [], [], $user->organization_id);

        return new UserResource($user->load('organization', 'roles'));
    }

    public function sendPasswordReset(User $user): JsonResponse
    {
        $this->authorize('platform.users.manage');
        if (config('mail.default') === 'log') {
            return response()->json(['message' => 'لم يُضبط خادم البريد بعد (MAIL_MAILER)، فلا يمكن إرسال الرابط.', 'sent' => false]);
        }
        try {
            $status = Password::broker()->sendResetLink(['email' => $user->email]);
        } catch (Throwable $e) {
            report($e);

            return response()->json(['message' => 'تعذر إرسال البريد. راجع إعدادات خادم البريد.', 'sent' => false]);
        }
        $sent = $status === Password::RESET_LINK_SENT;
        if ($sent) {
            $this->audit->log('user.password_reset_sent', $user, $user->email, [], [], $user->organization_id);
        }

        return response()->json(['message' => $status === Password::RESET_THROTTLED ? 'أُرسل رابط قبل لحظات. انتظر دقيقة ثم أعد المحاولة.' : __($status), 'sent' => $sent]);
    }

    /** For someone who lost both the phone and the recovery codes: they sign in with the password, then set it up again. */
    public function resetTwoFactor(User $user, TwoFactor $twoFactor): JsonResponse
    {
        $this->authorize('platform.users.manage');
        $twoFactor->disable($user);
        $user->tokens()->delete();
        $this->audit->log('user.two_factor_reset', $user, $user->email, [], [], $user->organization_id);

        return response()->json(['message' => 'تم إيقاف التحقق بخطوتين لهذا الحساب.']);
    }

    public function revokeSessions(User $user): JsonResponse
    {
        $this->authorize('platform.users.manage');
        $count = $user->tokens()->delete();
        $this->audit->log('user.sessions_revoked', $user, "{$count} sessions", [], [], $user->organization_id);

        return response()->json(['revoked' => $count]);
    }

    public function loginActivity(Request $request): JsonResponse
    {
        $this->authorize('platform.users.manage');

        return response()->json($this->paginateList($request, LoginActivity::query(), ['email', 'ip_address'], ['user_id', 'successful'], ['created_at'], '-created_at'));
    }
}
