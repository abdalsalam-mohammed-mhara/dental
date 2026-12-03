<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PatientPortalTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $doctor;

    protected int $patientId;

    protected int $otherPatientId;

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
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'سالم', 'last_name' => 'علي'])->json('data.id');
        $this->otherPatientId = $this->postJson('/api/v1/patients', ['first_name' => 'Other'])->json('data.id');
    }

    /** Staff invite + patient activation; returns the patient's bearer token. */
    protected function activate(string $email = 'salem@mail.test'): string
    {
        $this->actingAsUser($this->owner);
        $token = $this->postJson("/api/v1/patients/{$this->patientId}/portal/invite", ['email' => $email])->assertCreated()
            ->assertJsonPath('data.has_account', true)->assertJsonPath('data.is_active', false)->json('data.token');

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/auth/portal/invite?token='.$token)->assertOk()->assertJsonPath('data.email', $email)->assertJsonPath('data.name', 'سالم علي');

        return $this->postJson('/api/v1/auth/portal/activate', ['token' => $token, 'password' => 'Secret123', 'password_confirmation' => 'Secret123'])
            ->assertOk()->assertJsonPath('context.account_type', 'patient')->json('token');
    }

    protected function asPatient(string $bearer): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($bearer);
    }

    public function test_invite_activation_and_login(): void
    {
        $bearer = $this->activate();

        // The link is single-use.
        $this->app['auth']->forgetGuards();
        $this->withoutToken()->postJson('/api/v1/auth/portal/activate', ['token' => 'nope', 'password' => 'Secret123', 'password_confirmation' => 'Secret123'])
            ->assertJsonValidationErrors('token');

        $this->asPatient($bearer)->getJson('/api/v1/portal/overview')->assertOk()
            ->assertJsonPath('data.patient.first_name', 'سالم')->assertJsonPath('data.features.lab', true);

        $this->app['auth']->forgetGuards();
        $this->withoutToken()->postJson('/api/v1/auth/login', ['email' => 'salem@mail.test', 'password' => 'Secret123'])->assertOk()
            ->assertJsonPath('context.account_type', 'patient');

        // Staff see the state, never the password; patients never appear among staff.
        $this->actingAsUser($this->owner);
        $this->getJson("/api/v1/patients/{$this->patientId}/portal")->assertJsonPath('data.activated', true)->assertJsonPath('data.is_active', true);
        $this->assertNotContains('salem@mail.test', collect($this->getJson('/api/v1/staff')->json('data'))->pluck('email'));
        $patientUser = User::where('email', 'salem@mail.test')->first();
        $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $patientUser->id, 'commission_rate' => 50, 'items' => [['description' => 'x', 'unit_price' => 1]]])
            ->assertJsonValidationErrors('doctor_id');
    }

    public function test_patient_sees_only_own_data_and_no_staff_api(): void
    {
        $this->actingAsUser($this->owner);
        $mine = $this->postJson('/api/v1/invoices', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'commission_rate' => 50, 'notes' => 'ملاحظة داخلية',
            'items' => [['description' => 'كشف', 'unit_price' => 50]]])->assertCreated()->json('data.id');
        $theirs = $this->postJson('/api/v1/invoices', ['patient_id' => $this->otherPatientId, 'items' => [['description' => 'كشف', 'unit_price' => 70]]])->json('data.id');
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 20, 'method' => 'cash'])->assertCreated();

        $future = $this->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-20 10:00'])->assertCreated()->json('data.id');
        $otherAppt = $this->postJson('/api/v1/appointments', ['patient_id' => $this->otherPatientId, 'doctor_id' => $this->doctor->id, 'starts_at' => '2026-12-20 11:00'])->json('data.id');

        $bearer = $this->activate();
        $this->asPatient($bearer);

        $this->getJson('/api/v1/patients')->assertForbidden(); // staff API is closed to patients
        $this->getJson('/api/v1/platform/dashboard')->assertForbidden();

        $this->getJson('/api/v1/portal/overview')->assertJsonPath('data.balance.outstanding', '30.00')->assertJsonCount(1, 'data.upcoming');
        $this->getJson('/api/v1/portal/invoices')->assertJsonCount(1, 'data')->assertJsonPath('data.0.balance', '30.00');
        $this->getJson("/api/v1/portal/invoices/{$mine}")->assertOk()->assertJsonPath('data.items.0.description', 'كشف')
            ->assertJsonPath('data.payments.0.amount', '20.00')->assertJsonMissingPath('data.notes');
        $this->getJson("/api/v1/portal/invoices/{$theirs}")->assertNotFound();
        $this->getJson('/api/v1/portal/payments')->assertJsonCount(1, 'data');

        $this->postJson("/api/v1/portal/appointments/{$otherAppt}/cancel")->assertNotFound();
        $this->postJson("/api/v1/portal/appointments/{$future}/cancel", ['reason' => 'سفر'])->assertOk()->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.can_cancel', false);
        $this->postJson("/api/v1/portal/appointments/{$future}/cancel")->assertUnprocessable();
        $this->getJson('/api/v1/portal/appointments')->assertJsonCount(1, 'data');
    }

    public function test_lab_results_only_when_released_and_password_change(): void
    {
        $this->actingAsUser($this->owner);
        $test = $this->postJson('/api/v1/lab-tests', ['name' => 'سكر', 'unit' => 'mg/dL', 'price' => 10])->assertCreated()->json('data.id');
        $order = $this->postJson("/api/v1/patients/{$this->patientId}/lab-orders", ['test_ids' => [$test]])->assertCreated()->json('data');
        $item = $this->getJson("/api/v1/lab-orders/{$order['id']}")->json('data.items.0.id');

        $bearer = $this->activate();
        $this->asPatient($bearer)->getJson('/api/v1/portal/lab-results')->assertJsonCount(0, 'data');

        $this->actingAsUser($this->owner);
        $this->postJson("/api/v1/lab-orders/{$order['id']}/collect")->assertOk();
        $this->putJson("/api/v1/lab-orders/{$order['id']}/results", ['results' => [['id' => $item, 'value' => '130', 'flag' => 'high']]])->assertOk();
        $this->postJson("/api/v1/lab-orders/{$order['id']}/complete")->assertOk();

        $this->asPatient($bearer)->getJson('/api/v1/portal/lab-results')->assertJsonPath('data.0.items.0.result_value', '130')->assertJsonPath('data.0.items.0.result_flag', 'high');

        $this->postJson('/api/v1/portal/password', ['current_password' => 'wrong', 'password' => 'NewSecret1', 'password_confirmation' => 'NewSecret1'])->assertJsonValidationErrors('current_password');
        $this->postJson('/api/v1/portal/password', ['current_password' => 'Secret123', 'password' => 'NewSecret1', 'password_confirmation' => 'NewSecret1'])->assertOk();
    }

    public function test_revoke_and_cross_organization(): void
    {
        $bearer = $this->activate();

        $other = $this->makeOrganization('hospital');
        $this->actingAsUser($this->owner($other));
        $this->postJson("/api/v1/patients/{$this->patientId}/portal/invite", ['email' => 'x@mail.test'])->assertNotFound();
        $this->getJson("/api/v1/patients/{$this->patientId}/portal")->assertNotFound();

        $this->actingAsUser($this->owner);
        $this->postJson("/api/v1/patients/{$this->patientId}/portal/revoke")->assertOk()->assertJsonPath('data.is_active', false);

        $this->asPatient($bearer)->getJson('/api/v1/portal/overview')->assertUnauthorized(); // tokens revoked
        $this->app['auth']->forgetGuards();
        $this->withoutToken()->postJson('/api/v1/auth/login', ['email' => 'salem@mail.test', 'password' => 'Secret123'])->assertJsonValidationErrors('email');

        // A dental clinic has no lab: the endpoint is closed.
        $dental = $this->makeOrganization('dental_clinic');
        $this->actingAsUser($this->owner($dental));
        $pid = $this->postJson('/api/v1/patients', ['first_name' => 'D'])->json('data.id');
        $token = $this->postJson("/api/v1/patients/{$pid}/portal/invite", ['email' => 'd@mail.test'])->json('data.token');
        $this->app['auth']->forgetGuards();
        $b = $this->withoutToken()->postJson('/api/v1/auth/portal/activate', ['token' => $token, 'password' => 'Secret123', 'password_confirmation' => 'Secret123'])->json('token');
        $this->asPatient($b)->getJson('/api/v1/portal/lab-results')->assertNotFound();
        $this->getJson('/api/v1/portal/overview')->assertJsonPath('data.features.lab', false);
    }
}
