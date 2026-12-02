<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class AppointmentTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $reception;

    protected User $doctor;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-02 08:00:00');

        $this->org = $this->makeOrganization();
        $this->reception = $this->staff($this->org, 'receptionist');
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->reception);
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
    }

    protected function book(array $overrides = [])
    {
        return $this->postJson('/api/v1/appointments', array_merge([
            'patient_id' => $this->patientId,
            'doctor_id' => $this->doctor->id,
            'starts_at' => '2026-12-03 10:00:00',
            'duration_minutes' => 30,
        ], $overrides));
    }

    protected function newPatient(string $name = 'Other'): int
    {
        return $this->postJson('/api/v1/patients', ['first_name' => $name])->json('data.id');
    }

    public function test_doctor_cannot_be_double_booked(): void
    {
        $this->book()->assertCreated()->assertJsonPath('data.status', 'scheduled');

        $other = $this->newPatient();
        $this->book(['patient_id' => $other, 'starts_at' => '2026-12-03 10:15:00'])
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
        $this->book(['patient_id' => $other, 'starts_at' => '2026-12-03 09:45:00', 'duration_minutes' => 20])
            ->assertUnprocessable();

        // Back-to-back is fine (half-open intervals).
        $this->book(['patient_id' => $other, 'starts_at' => '2026-12-03 10:30:00'])->assertCreated();
        $this->book(['patient_id' => $this->newPatient('P3'), 'starts_at' => '2026-12-03 09:30:00'])->assertCreated();
    }

    public function test_patient_cannot_be_in_two_places_at_once(): void
    {
        $this->book()->assertCreated();
        $doctor2 = $this->staff($this->org, 'doctor');

        $this->book(['doctor_id' => $doctor2->id, 'starts_at' => '2026-12-03 10:10:00'])
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
    }

    public function test_cancelled_appointment_frees_the_slot_and_requires_reason(): void
    {
        $id = $this->book()->json('data.id');

        $this->postJson("/api/v1/appointments/{$id}/status", ['status' => 'cancelled'])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson("/api/v1/appointments/{$id}/status", ['status' => 'cancelled', 'reason' => 'طلب المريض'])->assertOk();

        $this->book(['patient_id' => $this->newPatient()])->assertCreated();
    }

    public function test_only_doctors_of_this_organization_can_be_booked(): void
    {
        $this->book(['doctor_id' => $this->reception->id])->assertUnprocessable()->assertJsonValidationErrors('doctor_id');

        $otherOrgDoctor = $this->staff($this->makeOrganization(), 'doctor');
        $this->book(['doctor_id' => $otherOrgDoctor->id])->assertUnprocessable()->assertJsonValidationErrors('doctor_id');
    }

    public function test_patient_of_another_organization_is_rejected(): void
    {
        $other = $this->makeOrganization();
        $this->actingAsUser($this->owner($other));
        $foreignPatient = $this->postJson('/api/v1/patients', ['first_name' => 'X'])->json('data.id');

        $this->actingAsUser($this->reception);
        $this->book(['patient_id' => $foreignPatient])->assertUnprocessable()->assertJsonValidationErrors('patient_id');
    }

    public function test_service_duration_sets_the_end_time(): void
    {
        $this->actingAsUser($this->owner($this->org));
        $serviceId = $this->postJson('/api/v1/services', ['name' => 'تنظيف', 'price' => 50, 'duration_minutes' => 45])->json('data.id');

        $this->actingAsUser($this->reception);
        $res = $this->book(['service_id' => $serviceId, 'duration_minutes' => null])->assertCreated();
        $this->assertSame('2026-12-03T08:45:00.000000Z', $res->json('data.ends_at'));
    }

    public function test_reschedule_checks_conflicts_and_keeps_length(): void
    {
        $first = $this->book(['duration_minutes' => 60])->json('data.id');
        $this->book(['patient_id' => $this->newPatient(), 'starts_at' => '2026-12-03 12:00:00'])->assertCreated();

        $this->patchJson("/api/v1/appointments/{$first}", ['starts_at' => '2026-12-03 11:30:00'])
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');

        $this->patchJson("/api/v1/appointments/{$first}", ['starts_at' => '2026-12-03 13:00:00'])
            ->assertOk()->assertJsonPath('data.ends_at', '2026-12-03T12:00:00.000000Z');
    }

    public function test_status_transitions_are_enforced(): void
    {
        $id = $this->book()->json('data.id');

        $this->postJson("/api/v1/appointments/{$id}/status", ['status' => 'arrived'])->assertOk();
        $this->postJson("/api/v1/appointments/{$id}/status", ['status' => 'completed'])->assertOk();
        $this->postJson("/api/v1/appointments/{$id}/status", ['status' => 'scheduled'])->assertUnprocessable();
        $this->patchJson("/api/v1/appointments/{$id}", ['starts_at' => '2026-12-04 10:00:00'])->assertUnprocessable();
    }

    public function test_doctor_sees_only_own_schedule_and_can_only_run_the_visit(): void
    {
        $mine = $this->book()->json('data.id');
        $doctor2 = $this->staff($this->org, 'doctor');
        $theirs = $this->book(['doctor_id' => $doctor2->id, 'patient_id' => $this->newPatient()])->json('data.id');
        $this->postJson("/api/v1/appointments/{$mine}/status", ['status' => 'arrived'])->assertOk();

        $this->actingAsUser($this->doctor);
        $this->getJson('/api/v1/appointments')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $mine);
        $this->getJson("/api/v1/appointments/{$theirs}")->assertNotFound();
        $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-05 10:00'])->assertForbidden();

        $this->postJson("/api/v1/appointments/{$mine}/status", ['status' => 'in_progress'])->assertOk();
        $this->postJson("/api/v1/appointments/{$mine}/status", ['status' => 'completed'])->assertOk();
    }

    public function test_availability_lists_busy_and_free_slots(): void
    {
        $this->book(['starts_at' => '2026-12-03 10:00:00', 'duration_minutes' => 60]);

        // Organization timezone is Africa/Tripoli (UTC+2): 09:00–21:00 local = 07:00–19:00 UTC.
        $res = $this->getJson("/api/v1/appointments/availability?doctor_id={$this->doctor->id}&date=2026-12-03&slot_minutes=60")->assertOk();

        $this->assertCount(1, $res->json('busy'));
        $starts = array_column($res->json('free_slots'), 'starts_at');
        $this->assertCount(11, $starts);
        // The booking was 10:00 clinic time = 08:00 UTC, so that slot is taken.
        $this->assertNotContains('2026-12-03T08:00:00+00:00', $starts);
        $this->assertContains('2026-12-03T09:00:00+00:00', $starts);
    }
}
