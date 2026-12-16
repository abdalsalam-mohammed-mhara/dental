<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;
use Illuminate\Support\Number;
use Throwable;

class BackupRun extends Command
{
    protected $signature = 'backup:run';

    protected $description = 'Make an encrypted backup of the database and the private files';

    public function handle(BackupService $backup): int
    {
        try {
            $file = $backup->run();
        } catch (Throwable $e) {
            report($e); // shows on the platform's system page
            $this->error($e->getMessage());

            return self::FAILURE;
        }
        $this->info($file.' ('.Number::fileSize(filesize($file)).')');

        return self::SUCCESS;
    }
}
