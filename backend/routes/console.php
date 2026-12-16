<?php

use App\Http\Controllers\Platform\SystemController;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schedule;

/*
| Scheduled work. One entry in the server's cron (or the scheduler container) runs it all:
|   * * * * * php artisan schedule:run
*/
Schedule::call(fn () => Cache::put(SystemController::HEARTBEAT, now()->toIso8601String(), now()->addDay()))->everyMinute()->name('heartbeat');
Schedule::command('reminders:send')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('auth:clear-resets')->daily();
Schedule::command('backup:run')->dailyAt('02:30')->withoutOverlapping(120)->when(fn () => filled(config('backup.key')));
