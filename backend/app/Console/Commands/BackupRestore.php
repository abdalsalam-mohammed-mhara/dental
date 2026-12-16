<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;
use Throwable;

class BackupRestore extends Command
{
    protected $signature = 'backup:restore {file : The backup file} {--into= : Only unpack into this folder, change nothing} {--force : Do not ask}';

    protected $description = 'Restore a backup over the current data, or unpack it to look inside';

    public function handle(BackupService $backup): int
    {
        try {
            if ($into = $this->option('into')) {
                $backup->extract($this->argument('file'), $into);
                $this->info("Unpacked into {$into}. It is NOT encrypted: delete it when done.");

                return self::SUCCESS;
            }
            $this->warn('This REPLACES the whole current database with the backup. Stop the system first.');
            if (! $this->option('force') && ! $this->confirm('Continue?')) {
                return self::FAILURE;
            }
            $this->info('Backing up the current data first: '.$backup->run());
            $backup->restore($this->argument('file'));
            $this->call('migrate', ['--force' => true]); // the backup may be older than the program
            $this->info('Restored.');

            return self::SUCCESS;
        } catch (Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }
    }
}
