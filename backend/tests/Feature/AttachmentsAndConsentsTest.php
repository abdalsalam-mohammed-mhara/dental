<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\PatientAttachment;
use App\Models\PatientConsent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AttachmentsAndConsentsTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected User $desk;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->seedCatalog();
        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->desk = $this->staff($this->org, 'receptionist');
        $this->patientId = $this->actingAsUser($this->owner)->postJson('/api/v1/patients', ['first_name' => 'Ali', 'last_name' => 'Salem'])->json('data.id');
        $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => now()->addDay()->setTime(10, 0)->toIso8601String()])->assertCreated();
    }

    protected function upload(string $category = 'xray', ?UploadedFile $file = null)
    {
        return $this->post("/api/v1/patients/{$this->patientId}/attachments", [
            'file' => $file ?? UploadedFile::fake()->image('panorama.jpg', 40, 20), 'category' => $category, 'title' => 'بانوراما',
        ], ['Accept' => 'application/json']);
    }

    protected function signature(): string
    {
        return 'data:image/png;base64,'.base64_encode(UploadedFile::fake()->image('s.png', 30, 10)->getContent());
    }

    public function test_clinical_files_follow_the_clinical_record(): void
    {
        $xray = $this->actingAsUser($this->doctor)->upload()->assertCreated()->assertJsonMissingPath('data.path')->json('data.id');
        $this->upload('document')->assertCreated();
        $file = PatientAttachment::withoutGlobalScopes()->find($xray);
        Storage::disk('local')->assertExists($file->path);
        $this->assertStringNotContainsString('panorama', $file->path);

        $this->get("/api/v1/attachments/{$xray}/file")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->get("/api/v1/attachments/{$xray}/file?thumb=1")->assertOk()->assertHeader('Content-Type', 'image/jpeg');

        // The desk sees the papers, not the X-ray; another doctor who never treated the patient neither.
        $this->assertSame(['document'], collect($this->actingAsUser($this->desk)->getJson("/api/v1/patients/{$this->patientId}/attachments")->assertOk()->json('data'))->pluck('category')->all());
        $this->getJson("/api/v1/attachments/{$xray}/file")->assertNotFound();
        $this->deleteJson("/api/v1/attachments/{$xray}")->assertNotFound();
        $this->actingAsUser($this->staff($this->org, 'doctor'))->getJson("/api/v1/attachments/{$xray}/file")->assertNotFound();

        $this->actingAsUser($this->owner)->deleteJson("/api/v1/attachments/{$xray}")->assertOk();
        Storage::disk('local')->assertExists($file->path); // archived, not erased
    }

    public function test_another_organization_never_reaches_a_file(): void
    {
        $id = $this->actingAsUser($this->doctor)->upload()->json('data.id');
        $this->actingAsUser($this->owner($this->makeOrganization()))->getJson("/api/v1/attachments/{$id}/file")->assertNotFound();
    }

    public function test_only_images_and_pdf_within_the_size_limit(): void
    {
        $this->actingAsUser($this->doctor);
        $this->upload('xray', UploadedFile::fake()->create('x.php', 5, 'text/php'))->assertJsonValidationErrors('file');
        $this->upload('xray', UploadedFile::fake()->create('x.svg', 5, 'image/svg+xml'))->assertJsonValidationErrors('file');
        $this->upload('xray', UploadedFile::fake()->create('big.pdf', 16000, 'application/pdf'))->assertJsonValidationErrors('file');
        $this->upload('secret')->assertJsonValidationErrors('category');
        $this->actingAsUser($this->staff($this->org, 'accountant'))->upload()->assertForbidden();
    }

    public function test_a_consent_is_signed_once_and_keeps_its_text(): void
    {
        $this->actingAsUser($this->desk)->postJson('/api/v1/consent-templates/starters')->assertForbidden();
        $templates = $this->actingAsUser($this->owner)->postJson('/api/v1/consent-templates/starters')->assertOk()->json('data');
        $this->postJson('/api/v1/consent-templates/starters')->assertJsonCount(count($templates), 'data'); // no duplicates

        $this->actingAsUser($this->desk);
        $body = ['template_id' => $templates[0]['id'], 'doctor_id' => $this->doctor->id, 'procedure' => 'حشوة عصب'];
        $preview = $this->postJson("/api/v1/patients/{$this->patientId}/consents/preview", $body)->assertOk()->json('data.body');
        $this->assertStringContainsString('Ali Salem', $preview);
        $this->assertStringContainsString('حشوة عصب', $preview);

        $url = "/api/v1/patients/{$this->patientId}/consents";
        $signed = $body + ['signer_name' => 'Ali Salem', 'signer_relation' => 'self'];
        $this->postJson($url, $signed + ['signature' => 'data:image/png;base64,bm90LWEtcG5n'])->assertJsonValidationErrors('signature');
        $id = $this->postJson($url, $signed + ['signature' => $this->signature()])->assertCreated()->json('data.id');

        // Editing the template leaves the signed text alone.
        $this->actingAsUser($this->owner)->patchJson("/api/v1/consent-templates/{$templates[0]['id']}", ['body' => 'نص جديد'])->assertOk();
        $this->getJson("/api/v1/consents/{$id}")->assertOk()->assertJsonPath('data.body', $preview)->assertJsonPath('data.intact', true);

        // A change behind the application's back is detected.
        DB::table('patient_consents')->where('id', $id)->update(['body' => 'غُيّر']);
        $this->getJson("/api/v1/consents/{$id}")->assertJsonPath('data.intact', false);

        $this->postJson("/api/v1/consents/{$id}/revoke", ['reason' => 'تراجع المريض'])->assertOk()->assertJsonPath('data.status', 'revoked');
        $this->postJson("/api/v1/consents/{$id}/revoke", ['reason' => 'x'])->assertJsonValidationErrors('reason');
        $this->actingAsUser($this->owner($this->makeOrganization()))->getJson("/api/v1/consents/{$id}")->assertNotFound();
        $this->assertSame(1, PatientConsent::withoutGlobalScopes()->count());
    }
}
