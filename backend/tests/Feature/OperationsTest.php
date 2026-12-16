<?php

namespace Tests\Feature;

use App\Models\ErrorReport;
use App\Services\BackupService;
use App\Services\ErrorRecorder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use PDO;
use RuntimeException;
use Tests\TestCase;

class OperationsTest extends TestCase
{
    use RefreshDatabase;

    protected string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->folder = storage_path('framework/testing/backups');
        File::deleteDirectory($this->folder);
        config(['backup.path' => $this->folder, 'backup.key' => base64_encode(random_bytes(32))]);
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->folder);
        parent::tearDown();
    }

    public function test_errors_are_grouped_and_keep_nothing_personal(): void
    {
        $recorder = app(ErrorRecorder::class);
        $query = new QueryException('sqlite', 'insert into patients values (?)', ['علي سالم'], new RuntimeException('near علي'));
        $recorder->exception($query);
        $recorder->exception($query);
        $recorder->browser('TypeError', 'cannot read "علي سالم" of ali@clinic.test 0912345678', 'http://x/assets/app.js?t=1:10', '/app/patients/55?q=ali');

        $this->assertSame(2, ErrorReport::where('source', 'server')->value('occurrences'));
        $browser = ErrorReport::where('source', 'browser')->first();
        $this->assertSame('/app/patients/#', $browser->path);
        $all = ErrorReport::all()->toJson(JSON_UNESCAPED_UNICODE);
        foreach (['علي', 'ali@', '0912345678', 'q=ali'] as $private) {
            $this->assertStringNotContainsString($private, $all);
        }
    }

    public function test_only_the_platform_reads_the_system_page(): void
    {
        $this->seedCatalog();
        $owner = $this->owner($this->makeOrganization());
        $this->postJson('/api/v1/client-errors', ['type' => 'x', 'message' => 'y'])->assertUnauthorized();
        $this->actingAsUser($owner)->postJson('/api/v1/client-errors', ['type' => 'TypeError', 'message' => 'boom'])->assertNoContent();
        $this->getJson('/api/v1/platform/system')->assertForbidden();

        $this->actingAsUser($this->platformUser())->getJson('/api/v1/platform/system')->assertOk()
            ->assertJsonPath('data.backup.configured', true)->assertJsonPath('data.backup.latest', null)->assertJsonPath('data.errors.0.message', 'boom');
        $this->postJson('/api/v1/platform/system/errors/'.ErrorReport::value('id').'/resolve')->assertOk();
        $this->getJson('/api/v1/platform/system')->assertJsonCount(0, 'data.errors');
    }

    public function test_a_backup_opens_only_with_its_key_and_detects_damage(): void
    {
        if (config('database.default') !== 'sqlite') {
            $this->markTestSkipped('SQLite backup.');
        }
        // VACUUM is not allowed inside the test transaction: give the service a plain file instead.
        $service = new class extends BackupService
        {
            protected function dumpDatabase(string $work): void
            {
                $db = new PDO("sqlite:{$work}/database.sqlite");
                $db->exec("create table t (v text); insert into t values ('سري')");
            }
        };
        Storage::disk('local')->put('attachments/1/x.jpg', str_repeat('secret-image', 200_000)); // more than one chunk
        $file = $service->run();
        $this->assertStringNotContainsString('secret-image', File::get($file));
        $this->assertSame([], File::glob(storage_path('app/backup-work-*')));
        $this->assertSame(basename($file), $service->latest()['name']);

        $out = "{$this->folder}/out";
        $service->extract($file, $out);
        $this->assertSame('سري', (new PDO("sqlite:{$out}/database.sqlite"))->query('select v from t')->fetchColumn());
        $this->assertSame(Storage::disk('local')->get('attachments/1/x.jpg'), File::get("{$out}/files/attachments/1/x.jpg"));

        File::put("{$this->folder}/cut", substr(File::get($file), 0, -50));
        $this->assertRefused(fn () => $service->extract("{$this->folder}/cut", "{$this->folder}/o2"));
        config(['backup.key' => base64_encode(random_bytes(32))]);
        $this->assertRefused(fn () => $service->extract($file, "{$this->folder}/o3"));
        config(['backup.key' => null]);
        $this->assertRefused(fn () => $service->run());
    }

    protected function assertRefused(callable $action): void
    {
        try {
            $action();
        } catch (RuntimeException $e) {
            $this->assertNotSame('', $e->getMessage());

            return;
        }
        $this->fail('It should have been refused.');
    }
}
