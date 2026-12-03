<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class TherapyAndInpatientTest extends TestCase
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
        Carbon::setTestNow('2026-12-15 10:00:00');

        $this->org = $this->makeOrganization('hospital');
        app(OrganizationProvisioner::class)->createDefaultRoles($this->org);
        $this->owner = $this->owner($this->org);
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->owner);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
    }

    // ---------------- Therapy ----------------

    public function test_physio_course_sessions_completion_void_and_billing(): void
    {
        $course = $this->postJson("/api/v1/patients/{$this->patientId}/physio-courses", [
            'title' => 'تأهيل الركبة', 'diagnosis' => 'خشونة', 'total_sessions' => 2, 'price' => 300, 'therapist_id' => $this->doctor->id,
        ])->assertCreated()->assertJsonPath('data.number', 'PT-2026-000001')->json('data');

        $this->postJson("/api/v1/physio-courses/{$course['id']}/sessions", ['pain_before' => 7, 'pain_after' => 5, 'details' => ['technique' => 'TENS']])->assertCreated()->assertJsonPath('data.done_sessions', 1);
        $this->postJson("/api/v1/physio-courses/{$course['id']}/sessions", ['pain_before' => 11])->assertJsonValidationErrors('pain_before');
        $res = $this->postJson("/api/v1/physio-courses/{$course['id']}/sessions", ['notes' => 'تحسن'])->assertCreated()->assertJsonPath('data.status', 'completed');
        $this->postJson("/api/v1/physio-courses/{$course['id']}/sessions", [])->assertUnprocessable(); // all done

        $first = $res->json('data.sessions.0.id');
        $this->postJson("/api/v1/physio-courses/{$course['id']}/sessions/{$first}/void", ['reason' => 'خطأ'])->assertOk()
            ->assertJsonPath('data.status', 'active')->assertJsonPath('data.done_sessions', 1)->assertJsonPath('data.sessions.0.status', 'void');
        $this->postJson("/api/v1/physio-courses/{$course['id']}/sessions", [])->assertCreated()->assertJsonPath('data.sessions.2.session_no', 3);

        $this->postJson("/api/v1/physio-courses/{$course['id']}/bill")->assertCreated()->assertJsonPath('data.total', '300.00')->assertJsonPath('data.doctor_id', $this->doctor->id);
        $this->postJson("/api/v1/physio-courses/{$course['id']}/bill")->assertUnprocessable();

        // Kinds are separate: the physio course is not reachable as an aesthetic one.
        $this->getJson("/api/v1/aesthetic-courses/{$course['id']}")->assertNotFound();
        $this->getJson('/api/v1/aesthetic-courses')->assertJsonCount(0, 'data');
    }

    public function test_therapy_access_and_modules(): void
    {
        $id = $this->postJson("/api/v1/patients/{$this->patientId}/aesthetic-courses", ['title' => 'ليزر', 'area' => 'الوجه', 'total_sessions' => 6, 'price' => 600])
            ->assertCreated()->assertJsonPath('data.number', 'AES-2026-000001')->json('data.id');

        $this->actingAsUser($this->staff($this->org, 'receptionist'));
        $this->getJson('/api/v1/aesthetic-courses')->assertForbidden();

        $this->actingAsUser($this->doctor); // own patients only, not this one
        $this->getJson('/api/v1/aesthetic-courses')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/aesthetic-courses/{$id}")->assertNotFound();

        $this->actingAsUser($this->owner($this->makeOrganization('physiotherapy_center')));
        $this->getJson('/api/v1/aesthetic-courses')->assertForbidden()->assertJsonPath('code', 'module_disabled');
        $this->getJson('/api/v1/physio-courses')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/physio-courses/{$id}")->assertNotFound();
    }

    // ---------------- Inpatient ----------------

    protected function ward(string $name, float $rate, array $beds): array
    {
        return $this->postJson('/api/v1/wards', ['name' => $name, 'daily_rate' => $rate, 'beds' => $beds])->assertCreated()->json('data');
    }

    public function test_admission_transfer_discharge_and_stay_billing(): void
    {
        $general = $this->ward('باطنة', 100, ['A1', 'A2']);
        $icu = $this->ward('عناية', 500, ['ICU1']);
        [$a1, $a2] = array_column($general['beds'], 'id');

        $adm = $this->postJson("/api/v1/patients/{$this->patientId}/admissions", ['bed_id' => $a1, 'doctor_id' => $this->doctor->id, 'diagnosis' => 'التهاب رئوي'])
            ->assertCreated()->assertJsonPath('data.number', 'ADM-2026-000001')->json('data');
        $this->postJson("/api/v1/patients/{$this->patientId}/admissions", ['bed_id' => $a2])->assertJsonValidationErrors('patient_id'); // already admitted
        $other = $this->postJson('/api/v1/patients', ['first_name' => 'Sara'])->json('data.id');
        $this->postJson("/api/v1/patients/{$other}/admissions", ['bed_id' => $a1])->assertJsonValidationErrors('bed_id'); // occupied

        Carbon::setTestNow('2026-12-17 09:00:00');
        $this->postJson("/api/v1/admissions/{$adm['id']}/transfer", ['bed_id' => $icu['beds'][0]['id']])->assertOk()->assertJsonPath('data.bed.code', 'ICU1');
        $this->postJson("/api/v1/patients/{$other}/admissions", ['bed_id' => $a1])->assertCreated(); // A1 freed by the transfer

        $this->postJson("/api/v1/admissions/{$adm['id']}/notes", ['temperature' => 38.2, 'pulse' => 96, 'note' => 'حرارة'])->assertCreated()->assertJsonPath('data.notes.0.pulse', 96);
        $this->postJson("/api/v1/admissions/{$adm['id']}/bill")->assertUnprocessable(); // not discharged yet

        Carbon::setTestNow('2026-12-18 12:00:00');
        $this->postJson("/api/v1/admissions/{$adm['id']}/discharge", ['discharge_summary' => 'تحسن', 'discharge_type' => 'home'])->assertOk()->assertJsonPath('data.status', 'discharged');
        $this->postJson("/api/v1/admissions/{$adm['id']}/notes", ['note' => 'x'])->assertUnprocessable();

        // 15→17 in general (2 days × 100) + 17→18 in ICU (1 day × 500).
        $this->postJson("/api/v1/admissions/{$adm['id']}/bill")->assertCreated()->assertJsonPath('data.total', '700.00');
        $this->postJson("/api/v1/admissions/{$adm['id']}/bill")->assertUnprocessable();
        $this->getJson('/api/v1/wards')->assertJsonPath('data.1.beds.0.current_admission', null); // ICU1 free again
    }

    public function test_inpatient_visibility_rules(): void
    {
        $ward = $this->ward('باطنة', 100, ['B1']);
        $id = $this->postJson("/api/v1/patients/{$this->patientId}/admissions", ['bed_id' => $ward['beds'][0]['id'], 'diagnosis' => 'سري'])->json('data.id');

        $this->actingAsUser($this->staff($this->org, 'branch_manager')); // inpatient.view, no records
        $this->getJson("/api/v1/admissions/{$id}")->assertOk()->assertJsonPath('data.can.clinical', false)->assertJsonMissingPath('data.diagnosis');
        $this->getJson('/api/v1/admissions')->assertJsonMissingPath('data.0.diagnosis');
        $this->postJson("/api/v1/admissions/{$id}/notes", ['note' => 'x'])->assertForbidden();

        $nurse = $this->staff($this->org, 'nurse');
        $this->actingAsUser($nurse);
        $this->getJson("/api/v1/admissions/{$id}")->assertJsonPath('data.diagnosis', 'سري');
        $this->postJson("/api/v1/admissions/{$id}/notes", ['spo2' => 97])->assertCreated();
        $this->postJson("/api/v1/admissions/{$id}/discharge", [])->assertForbidden();

        $this->actingAsUser($this->owner($this->makeOrganization('hospital')));
        $this->getJson("/api/v1/admissions/{$id}")->assertNotFound();
        $this->getJson('/api/v1/wards')->assertJsonCount(0, 'data');

        $this->actingAsUser($this->owner($this->makeOrganization('dental_clinic')));
        $this->getJson('/api/v1/wards')->assertForbidden()->assertJsonPath('code', 'module_disabled');
    }
}
