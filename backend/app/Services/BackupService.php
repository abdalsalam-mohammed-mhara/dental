<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use ZipArchive;

/**
 * One encrypted file per backup: the whole database + the private files (X-rays, signatures, logos).
 * Encrypted with libsodium's secretstream, which also detects a damaged, cut or altered file.
 */
class BackupService
{
    public const EXTENSION = '.mpbak';

    protected const CHUNK = 1 << 20;

    protected const MAGIC = 'MPBAK1';

    public function run(): string
    {
        $key = $this->key();
        File::ensureDirectoryExists(config('backup.path'), 0700);
        $work = $this->workFolder();

        try {
            $this->dumpDatabase($work);
            $this->zip($work);
            $name = 'backup-'.now()->format('Y-m-d-His').'-'.Str::lower(Str::random(4)).self::EXTENSION;
            $target = config('backup.path').DIRECTORY_SEPARATOR.$name;
            $this->encrypt("{$work}/backup.zip", "{$target}.part", $key);
            $this->verify("{$target}.part", $key);
            File::move("{$target}.part", $target); // a half-written file never looks like a backup
        } finally {
            File::deleteDirectory($work);
        }
        $this->prune();

        return $target;
    }

    /** Decrypts and unpacks into a folder, touching nothing else. */
    public function extract(string $file, string $into): void
    {
        File::ensureDirectoryExists($into, 0700);
        $zipFile = "{$into}/backup.zip";
        $out = fopen($zipFile, 'wb');
        try {
            $this->decrypt($file, $this->key(), fn (string $chunk) => fwrite($out, $chunk));
        } finally {
            fclose($out);
        }
        $zip = new ZipArchive;
        if ($zip->open($zipFile) !== true || ! $zip->extractTo($into)) {
            throw new RuntimeException('The backup could not be unpacked.');
        }
        $zip->close();
        File::delete($zipFile);
    }

    /** Replaces the current database and private files with those of the backup. */
    public function restore(string $file): void
    {
        $work = $this->workFolder();
        try {
            $this->extract($file, $work);
            $this->loadDatabase($work);
            if (File::isDirectory("{$work}/files")) {
                File::copyDirectory("{$work}/files", Storage::disk('local')->path(''));
            }
        } finally {
            File::deleteDirectory($work);
        }
    }

    /** @return array{name: string, size: int, at: string}|null */
    public function latest(): ?array
    {
        $file = collect(File::glob(config('backup.path').'/*'.self::EXTENSION))->sortByDesc(fn ($f) => filemtime($f))->first();

        return $file ? ['name' => basename($file), 'size' => filesize($file), 'at' => date(DATE_ATOM, filemtime($file))] : null;
    }

    public function configured(): bool
    {
        return filled(config('backup.key'));
    }

    // ------------------------------------------------------------------

    protected function key(): string
    {
        $key = base64_decode((string) config('backup.key'), true);
        if (! $key || strlen($key) !== SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_KEYBYTES) {
            throw new RuntimeException('BACKUP_KEY is missing or wrong. Create one with: php artisan backup:key');
        }

        return $key;
    }

    protected function workFolder(): string
    {
        $work = storage_path('app/backup-work-'.Str::random(8));
        File::ensureDirectoryExists($work, 0700);

        return $work;
    }

    protected function connection(): array
    {
        return config('database.connections.'.config('database.default'));
    }

    protected function dumpDatabase(string $work): void
    {
        $c = $this->connection();
        if ($c['driver'] === 'sqlite') {
            DB::statement('VACUUM INTO ?', ["{$work}/database.sqlite"]); // consistent copy while the system is in use

            return;
        }
        $result = Process::timeout(3600)->run([
            $this->binary('mysqldump'), '--defaults-extra-file='.$this->credentials($work, $c), '--single-transaction', '--quick',
            '--no-tablespaces', '--default-character-set=utf8mb4', "--result-file={$work}/database.sql", $c['database'],
        ]);
        File::delete("{$work}/my.cnf");
        if ($result->failed()) {
            throw new RuntimeException('mysqldump failed: '.Str::limit($result->errorOutput(), 300));
        }
    }

    protected function loadDatabase(string $work): void
    {
        $c = $this->connection();
        $source = $c['driver'] === 'sqlite' ? "{$work}/database.sqlite" : "{$work}/database.sql";
        if (! File::exists($source)) {
            throw new RuntimeException('This backup was made from another kind of database.');
        }
        if ($c['driver'] === 'sqlite') {
            DB::purge();
            File::delete(["{$c['database']}-wal", "{$c['database']}-shm"]);
            if (! File::copy($source, $c['database'])) {
                throw new RuntimeException('The database file is in use. Stop the system first.');
            }

            return;
        }
        $result = Process::timeout(3600)->input(fopen($source, 'rb'))->run([
            $this->binary('mysql'), '--defaults-extra-file='.$this->credentials($work, $c), '--default-character-set=utf8mb4', $c['database'],
        ]);
        if ($result->failed()) {
            throw new RuntimeException('mysql failed: '.Str::limit($result->errorOutput(), 300));
        }
    }

    protected function binary(string $name): string
    {
        return config('backup.mysql_bin') ? rtrim(config('backup.mysql_bin'), '/\\').DIRECTORY_SEPARATOR.$name : $name;
    }

    /** The password goes through a private file, never on the command line where other users see it. */
    protected function credentials(string $work, array $c): string
    {
        $quote = fn ($v) => '"'.addcslashes((string) $v, '"\\').'"';
        $file = "{$work}/my.cnf";
        File::put($file, "[client]\nhost={$quote($c['host'])}\nport={$quote($c['port'])}\nuser={$quote($c['username'])}\npassword={$quote($c['password'])}\n"
            // MariaDB's client refuses MySQL's own certificate; Laravel's connection does not check it either.
            ."loose-skip-ssl-verify-server-cert\n");
        @chmod($file, 0600);

        return $file;
    }

    protected function zip(string $work): void
    {
        $zip = new ZipArchive;
        if ($zip->open("{$work}/backup.zip", ZipArchive::CREATE) !== true) {
            throw new RuntimeException('The backup archive could not be created.');
        }
        foreach (File::glob("{$work}/database.*") as $file) {
            $zip->addFile($file, basename($file));
        }
        $disk = Storage::disk('local');
        foreach ($disk->allFiles() as $path) {
            $zip->addFile($disk->path($path), "files/{$path}");
        }
        if (! $zip->close()) {
            throw new RuntimeException('The backup archive could not be written. Is the disk full?');
        }
    }

    protected function encrypt(string $from, string $to, string $key): void
    {
        $in = fopen($from, 'rb');
        $out = fopen($to, 'wb');
        [$state, $header] = sodium_crypto_secretstream_xchacha20poly1305_init_push($key);
        $write = function (string $bytes) use ($out) {
            if (fwrite($out, $bytes) !== strlen($bytes)) {
                throw new RuntimeException('The backup could not be written. Is the disk full?');
            }
        };
        try {
            $write(self::MAGIC.$header);
            do {
                $chunk = (string) stream_get_contents($in, self::CHUNK);
                $last = feof($in) || strlen($chunk) < self::CHUNK;
                $tag = $last ? SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL : SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_MESSAGE;
                $write(sodium_crypto_secretstream_xchacha20poly1305_push($state, $chunk, '', $tag));
            } while (! $last);
        } finally {
            fclose($in);
            fclose($out);
        }
    }

    protected function decrypt(string $file, string $key, callable $write): void
    {
        $in = @fopen($file, 'rb') ?: throw new RuntimeException('The backup file was not found.');
        try {
            if (fread($in, strlen(self::MAGIC)) !== self::MAGIC) {
                throw new RuntimeException('This is not a backup of this system.');
            }
            $state = sodium_crypto_secretstream_xchacha20poly1305_init_pull(fread($in, SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_HEADERBYTES), $key);
            $tag = null;
            while ($tag !== SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_TAG_FINAL) {
                $chunk = (string) stream_get_contents($in, self::CHUNK + SODIUM_CRYPTO_SECRETSTREAM_XCHACHA20POLY1305_ABYTES);
                $opened = $chunk === '' ? false : sodium_crypto_secretstream_xchacha20poly1305_pull($state, $chunk);
                if ($opened === false) {
                    throw new RuntimeException('The backup is damaged, incomplete, or was made with another key.');
                }
                [$plain, $tag] = $opened;
                $write($plain);
            }
        } finally {
            fclose($in);
        }
    }

    /** Reads the finished file back completely: a backup nobody can open is not a backup. */
    protected function verify(string $file, string $key): void
    {
        $this->decrypt($file, $key, fn () => null);
    }

    protected function prune(): void
    {
        $files = collect(File::glob(config('backup.path').'/*'.self::EXTENSION))->sortByDesc(fn ($f) => filemtime($f))->values();
        $limit = now()->subDays(max(1, config('backup.keep_days')))->getTimestamp();
        // The newest is always kept, however old.
        $files->slice(1)->filter(fn ($f) => filemtime($f) < $limit)->each(fn ($f) => File::delete($f));
    }
}
