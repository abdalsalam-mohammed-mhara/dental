<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Organization;
use App\Models\Patient;
use App\Models\User;
use App\Services\AllergyChecker;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MedicalAlertsTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        $this->org = $this->makeOrganization('hospital');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->patientId = $this->actingAsUser($this->owner)->postJson('/api/v1/patients', [
            'first_name' => 'Ali', 'allergies' => 'حساسية من البنسلين', 'chronic_diseases' => 'سكري', 'emergency_contact_name' => 'Sara', 'emergency_contact_phone' => '0911111111',
        ])->assertCreated()->assertJsonPath('data.allergies', 'حساسية من البنسلين')->json('data.id');
        $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => now()->addDay()->setTime(10, 0)->toIso8601String()])->assertCreated();
    }

    public function test_medical_background_is_shown_only_to_the_care_team_and_the_desk(): void
    {
        $url = "/api/v1/patients/{$this->patientId}";
        foreach (['doctor', 'receptionist', 'nurse'] as $role) {
            $user = $role === 'doctor' ? $this->doctor : $this->staff($this->org, $role);
            $this->actingAsUser($user)->getJson($url)->assertOk()->assertJsonPath('data.allergies', 'حساسية من البنسلين');
        }
        $this->actingAsUser($this->staff($this->org, 'accountant'))->getJson($url)->assertOk()->assertJsonMissingPath('data.allergies');
        // Lists never carry it.
        $this->actingAsUser($this->owner)->getJson('/api/v1/patients')->assertOk()->assertJsonMissingPath('data.0.allergies');
    }

    public function test_a_conflicting_drug_needs_confirmation_and_is_logged(): void
    {
        $this->actingAsUser($this->doctor);
        $url = "/api/v1/patients/{$this->patientId}/prescriptions";
        $body = ['items' => [['drug_name' => 'Augmentin 1g', 'quantity' => 1]]];

        $this->postJson($url, $body)->assertStatus(409)->assertJsonPath('code', 'allergy_conflict')->assertJsonPath('conflicts.0.drug', 'Augmentin 1g');
        $this->assertDatabaseCount('prescriptions', 0);

        $id = $this->postJson($url, $body + ['acknowledge_allergies' => true])->assertCreated()->json('data.id');
        $this->assertDatabaseHas('audit_logs', ['action' => 'prescription.allergy_overridden', 'auditable_id' => $id]);
        $this->getJson("/api/v1/prescriptions/{$id}")->assertOk()->assertJsonPath('data.allergy_conflicts.0.allergy', 'penicillin');

        $this->postJson($url, ['items' => [['drug_name' => 'Paracetamol 500mg']]])->assertCreated();
    }

    public function test_the_checker_reads_arabic_and_english_names(): void
    {
        $check = fn (string $allergies, string $drug) => app(AllergyChecker::class)->conflicts(new Patient(['allergies' => $allergies]), [$drug]) !== [];

        $this->assertTrue($check('بنسلين', 'Amoxicillin 500mg'));
        $this->assertTrue($check('Penicillin', 'أوجمنتين'));
        $this->assertTrue($check('الأسبرين', 'بروفين 400'));
        $this->assertTrue($check('Metronidazole', 'METRONIDAZOLE 500'));
        $this->assertFalse($check('بنسلين', 'Paracetamol'));
        $this->assertFalse($check('لا يوجد', 'Amoxicillin'));
        $this->assertFalse($check('', 'Amoxicillin'));
    }

    public function test_opening_a_file_is_logged_once_per_visit_and_readable_by_the_owner_only(): void
    {
        $this->actingAsUser($this->doctor);
        $this->getJson("/api/v1/patients/{$this->patientId}")->assertOk();
        $this->getJson("/api/v1/patients/{$this->patientId}")->assertOk();
        $this->assertSame(1, AuditLog::where('action', 'patient.viewed')->where('user_id', $this->doctor->id)->count());

        $this->travel(20)->minutes();
        $this->getJson("/api/v1/patients/{$this->patientId}")->assertOk();
        $this->assertSame(2, AuditLog::where('action', 'patient.viewed')->where('user_id', $this->doctor->id)->count());

        $this->getJson("/api/v1/patients/{$this->patientId}/access-log")->assertForbidden();
        $this->getJson('/api/v1/audit-logs')->assertForbidden();

        $this->actingAsUser($this->owner);
        $this->getJson("/api/v1/patients/{$this->patientId}/access-log")->assertOk()->assertJsonPath('data.0.user.name', 'Doctor');
        $this->assertNotEmpty($this->getJson('/api/v1/audit-logs?kind=access')->assertOk()->json('data'));
    }

    public function test_the_audit_log_masks_medical_text_and_stays_inside_the_organization(): void
    {
        $this->actingAsUser($this->owner)->patchJson("/api/v1/patients/{$this->patientId}", ['allergies' => 'لاتكس'])->assertOk();
        $log = AuditLog::where('action', 'patient.updated')->latest('id')->first();
        $this->assertSame('•••', $log->new_values['allergies']);

        $other = $this->makeOrganization('dental_clinic');
        $actions = collect($this->actingAsUser($this->owner($other))->getJson('/api/v1/audit-logs')->assertOk()->json('data'))->pluck('action');
        $this->assertNotContains('patient.updated', $actions);

        $row = collect($this->actingAsUser($this->platformUser())->getJson('/api/v1/platform/audit-logs?filter[action]=patient.updated')->assertOk()->json('data'))->first();
        $this->assertNull($row['new_values']);
    }
}
