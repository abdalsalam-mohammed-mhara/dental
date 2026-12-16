<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class BackupKey extends Command
{
    protected $signature = 'backup:key';

    protected $description = 'Print a new backup encryption key to put in .env';

    public function handle(): int
    {
        $this->line('BACKUP_KEY='.base64_encode(sodium_crypto_secretstream_xchacha20poly1305_keygen()));
        $this->newLine();
        $this->warn('Put it in .env AND keep a copy away from this server. Without it the backups cannot be opened.');
        if (config('backup.key')) {
            $this->warn('A key is already set: older backups still need the OLD key.');
        }

        return self::SUCCESS;
    }
}
