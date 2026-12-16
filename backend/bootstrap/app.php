<?php

use App\Http\Middleware\EnsureModuleEnabled;
use App\Http\Middleware\EnsureUserType;
use App\Http\Middleware\ResolveTenant;
use App\Services\ErrorRecorder;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'user.type' => EnsureUserType::class,
            'tenant' => ResolveTenant::class,
            'module' => EnsureModuleEnabled::class,
        ]);
        $middleware->throttleApi('api');
        // Behind a reverse proxy (HTTPS in front of the container) list its address in TRUSTED_PROXIES.
        if ($proxies = env('TRUSTED_PROXIES')) {
            $middleware->trustProxies(at: $proxies === '*' ? '*' : explode(',', $proxies));
        }
        // The tenant must be known BEFORE route-model binding, otherwise bound tenant
        // models would be resolved without the organization scope.
        $middleware->prependToPriorityList(
            SubstituteBindings::class,
            EnsureUserType::class,
        );
        $middleware->prependToPriorityList(
            SubstituteBindings::class,
            ResolveTenant::class,
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->report(function (Throwable $e) {
            app(ErrorRecorder::class)->exception($e); // besides the log file
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        // A missing (or another tenant's / another patient's) record: a plain message, never model class names or ids.
        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            if ($request->is('api/*') && $e->getPrevious() instanceof ModelNotFoundException) {
                return response()->json(['message' => 'السجل غير موجود.'], 404);
            }
        });
    })->create();
