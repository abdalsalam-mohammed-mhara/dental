<?php

namespace App\Providers;

use App\Models\User;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Events\DiagnosingHealth;
use Illuminate\Http\Request;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // One tenant context per request (scoped = reset between requests / queue jobs).
        $this->app->scoped(TenantContext::class);
        $this->app->scoped(BranchContext::class);
    }

    public function boot(): void
    {
        // Fail loudly in development when a field is silently dropped by $fillable.
        Model::preventSilentlyDiscardingAttributes(! $this->app->isProduction());

        // Permission codes ("patients.view", "platform.plans.manage") are checked against the
        // user's roles. Returning null (not false) lets model policies decide other abilities.
        Gate::before(function (User $user, string $ability) {
            if (str_contains($ability, '.') && $user->hasPermission($ability)) {
                return true;
            }

            return null;
        });

        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(120)->by($request->user()?->id ?: $request->ip()));

        // /up answers 500 when the database is unreachable, so monitoring notices.
        Event::listen(DiagnosingHealth::class, fn () => DB::select('select 1'));

        // The reset page lives in the web app, not in the API.
        ResetPassword::createUrlUsing(fn (User $user, string $token) => rtrim(config('app.frontend_url'), '/').'/reset-password?'.http_build_query(['token' => $token, 'email' => $user->email]));
        ResetPassword::toMailUsing(fn (User $user, string $token) => (new MailMessage)
            ->subject('تعيين كلمة مرور جديدة — '.config('app.name'))
            ->greeting('مرحباً '.$user->name)
            ->line('وصلنا طلب لتعيين كلمة مرور جديدة لحسابك.')
            ->action('تعيين كلمة المرور', call_user_func(ResetPassword::$createUrlCallback, $user, $token))
            ->line('الرابط صالح لمدة '.config('auth.passwords.users.expire').' دقيقة ولمرة واحدة.')
            ->line('إذا لم تطلب ذلك فتجاهل هذه الرسالة: كلمة مرورك لم تتغير.')
            ->salutation(config('app.name')));

        RateLimiter::for('login', fn (Request $request) => [
            Limit::perMinute(5)->by(strtolower((string) ($request->input('email') ?: $request->input('challenge') ?: $request->user()?->id)).'|'.$request->ip()),
            Limit::perMinute(30)->by($request->ip()),
        ]);
    }
}
