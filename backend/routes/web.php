<?php

use Illuminate\Support\Facades\Route;

/*
| In production the built web app sits in public/ (its page saved as app.html) and every address
| that is not a file or an API call opens it. In development Vite serves it on port 5173.
*/
Route::get('/{any?}', function () {
    $page = public_path('app.html');
    if (! is_file($page)) {
        return redirect()->away(config('app.frontend_url'));
    }

    return response()->file($page, [
        'Content-Type' => 'text/html; charset=UTF-8',
        'Cache-Control' => 'no-cache',
        'X-Content-Type-Options' => 'nosniff',
        'X-Frame-Options' => 'DENY',
        'Referrer-Policy' => 'same-origin',
        'Permissions-Policy' => 'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy' => "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    ]);
})->where('any', '^(?!api/|storage/|up$).*$')->withoutMiddleware('web');
