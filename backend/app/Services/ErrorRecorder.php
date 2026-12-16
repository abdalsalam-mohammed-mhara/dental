<?php

namespace App\Services;

use App\Models\ErrorReport;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Collects the errors of the server and of people's browsers in one list for the platform.
 * Nothing personal is kept: a database error keeps its code only (its text contains the values),
 * numbers and quoted text are removed from messages and addresses.
 */
class ErrorRecorder
{
    protected const MAX_ROWS = 2000;

    public function exception(Throwable $e): void
    {
        $message = $e instanceof QueryException ? 'SQLSTATE '.$e->getCode() : $e->getMessage();
        $location = Str::after(str_replace('\\', '/', $e->getFile()), str_replace('\\', '/', base_path()).'/').':'.$e->getLine();
        $this->record('server', $e::class, $message, $location, app()->runningInConsole() ? 'console' : request()->path());
    }

    public function browser(string $type, string $message, ?string $location, ?string $path): void
    {
        $this->record('browser', $type, $message, $location, $path);
    }

    protected function record(string $source, string $type, string $message, ?string $location, ?string $path): void
    {
        try {
            if (DB::transactionLevel() > 0 && ! app()->runningUnitTests()) {
                return; // it would be rolled back (or keep a broken transaction alive); the log file has it
            }
            $type = Str::limit($type, 140, '');
            $message = Str::limit($this->clean($message), 490, '');
            $location = $location ? Str::limit(preg_replace('/[?#][^:]*/', '', $location), 290, '') : null;
            $values = [
                'last_seen_at' => now(), 'resolved_at' => null, 'organization_id' => app(TenantContext::class)->id(),
                'path' => $path ? Str::limit('/'.ltrim(preg_replace('/\d+/', '#', strtok($path, '?')), '/'), 190, '') : null,
            ];
            $fingerprint = hash('sha256', implode('|', [$source, $type, $message, $location]));
            if (ErrorReport::where('fingerprint', $fingerprint)->increment('occurrences', 1, $values)) {
                return;
            }
            if (ErrorReport::count() < self::MAX_ROWS) {
                ErrorReport::create(['fingerprint' => $fingerprint, 'source' => $source, 'type' => $type, 'message' => $message, 'location' => $location] + $values);
            }
        } catch (Throwable) {
            // Recording an error must never cause another one.
        }
    }

    protected function clean(string $text): string
    {
        $text = preg_replace('/[\w.+-]+@[\w-]+\.[\w.-]+/u', '[email]', $text);
        $text = preg_replace('/"[^"]{3,}"/u', '"…"', $text);

        return trim(preg_replace('/\d{4,}/', '#', $text));
    }
}
