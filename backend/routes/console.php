<?php

use Illuminate\Support\Facades\Schedule;

/*
| Scheduled work. One entry in the server's cron (or the scheduler container) runs it all:
|   * * * * * php artisan schedule:run
*/
Schedule::command('reminders:send')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('auth:clear-resets')->daily();
