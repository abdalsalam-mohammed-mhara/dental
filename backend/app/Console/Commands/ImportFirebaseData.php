<?php

namespace App\Console\Commands;

use App\Models\Organization;
use App\Models\User;
use App\Services\Legacy\FirebaseImporter;
use Illuminate\Console\Command;
use Throwable;

/**
 * php artisan legacy:import-firebase <org id|slug> <export.json> [--actor=email] [--dry-run]
 *
 * The JSON comes from tools/firebase-export/export.mjs (old React + Firebase app).
 * Safe to re-run: documents already imported are skipped.
 */
class ImportFirebaseData extends Command
{
    protected $signature = 'legacy:import-firebase
        {organization : Target organization id or slug}
        {file : Path to the firebase-dental-v1 JSON export}
        {--actor= : Email of the organization user recorded as creator (default: the organization owner)}
        {--dry-run : Run everything, report, then roll back}';

    protected $description = 'Import patients, services, stock, invoices, payments, expenses and appointments from the old Firebase app';

    public function handle(FirebaseImporter $importer): int
    {
        $key = $this->argument('organization');
        $org = Organization::where('slug', $key)->orWhere('id', ctype_digit((string) $key) ? (int) $key : 0)->first();
        if (! $org) {
            $this->error("Organization \"{$key}\" not found.");

            return self::FAILURE;
        }

        $path = $this->argument('file');
        $export = is_file($path) ? json_decode((string) file_get_contents($path), true) : null;
        if (! is_array($export)) {
            $this->error("Cannot read JSON from \"{$path}\".");

            return self::FAILURE;
        }

        $actor = User::where('organization_id', $org->id)
            ->when($this->option('actor'), fn ($q, $email) => $q->where('email', $email),
                fn ($q) => $q->whereHas('roles', fn ($r) => $r->where('code', 'org_owner')))
            ->first();
        if (! $actor) {
            $this->error('No acting user found in this organization (check --actor).');

            return self::FAILURE;
        }

        $dry = (bool) $this->option('dry-run');
        $this->info(($dry ? '[DRY RUN] ' : '')."Importing into \"{$org->name}\" as {$actor->email}…");

        try {
            $importer->run($org, $actor, $export, $dry);
        } catch (Throwable $e) {
            $this->error('Import stopped, nothing was saved: '.$e->getMessage());

            return self::FAILURE;
        }

        $this->table(['Type', 'Created', 'Already imported', 'Failed'],
            collect($importer->counts)->map(fn ($c, $type) => [$type, $c['created'], $c['skipped'], $c['failed']])->values()->all());

        foreach (array_slice($importer->warnings, 0, 200) as $w) {
            $this->warn('• '.$w);
        }
        if (count($importer->warnings) > 200) {
            $this->warn('… and '.(count($importer->warnings) - 200).' more warnings.');
        }
        $this->info($dry ? 'Dry run finished: everything was rolled back.' : 'Import finished.');

        return self::SUCCESS;
    }
}
