<?php

namespace App\Providers;

use App\Models\User;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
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

        RateLimiter::for('login', fn (Request $request) => [
            Limit::perMinute(5)->by(strtolower((string) $request->input('email')).'|'.$request->ip()),
            Limit::perMinute(30)->by($request->ip()),
        ]);
    }
}
