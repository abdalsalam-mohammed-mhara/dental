<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SettingsTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        $this->org = $this->makeOrganization();
        $this->owner = $this->owner($this->org);
        $this->actingAsUser($this->owner);
    }

    public function test_owner_updates_identity_and_preferences(): void
    {
        $this->patchJson('/api/v1/settings', [
            'name' => 'عيادة الابتسامة', 'phone' => '0911111111', 'timezone' => 'Africa/Cairo',
            'working_hours' => ['start' => '10:00', 'end' => '18:00'], 'invoice_footer' => 'شكراً لزيارتكم', 'tax_number' => 'TX-1',
        ])->assertOk()->assertJsonPath('data.name', 'عيادة الابتسامة')->assertJsonPath('data.working_hours.end', '18:00');

        $this->getJson('/api/v1/me')->assertJsonPath('context.organization.name', 'عيادة الابتسامة')
            ->assertJsonPath('context.organization.timezone', 'Africa/Cairo')
            ->assertJsonPath('context.organization.invoice_footer', 'شكراً لزيارتكم');

        $this->patchJson('/api/v1/settings', ['timezone' => 'Mars/Base'])->assertUnprocessable()->assertJsonValidationErrors('timezone');
        $this->patchJson('/api/v1/settings', ['working_hours' => ['start' => '18:00', 'end' => '10:00']])->assertJsonValidationErrors('working_hours.end');
        // Plan, status and modules are not editable here.
        $this->patchJson('/api/v1/settings', ['status' => 'active', 'settings' => ['x' => 1]])->assertOk();
        $this->assertArrayNotHasKey('x', $this->org->fresh()->settings);
    }

    public function test_currency_is_locked_once_money_is_recorded(): void
    {
        $this->patchJson('/api/v1/settings', ['currency' => 'egp'])->assertOk()->assertJsonPath('data.currency', 'EGP');

        $patient = $this->postJson('/api/v1/patients', ['first_name' => 'Ali'])->json('data.id');
        $this->postJson('/api/v1/payments', ['patient_id' => $patient, 'amount' => 10, 'method' => 'cash'])->assertCreated();

        $this->patchJson('/api/v1/settings', ['currency' => 'USD'])->assertUnprocessable();
        $this->patchJson('/api/v1/settings', ['currency' => 'EGP', 'city' => 'طرابلس'])->assertOk()->assertJsonPath('data.currency_locked', true);
    }

    public function test_logo_upload_is_served_publicly_and_replaced(): void
    {
        Storage::fake('local');
        $url = $this->postJson('/api/v1/settings/logo', ['logo' => UploadedFile::fake()->image('logo.png', 200, 100)])->assertOk()->json('data.logo_url');
        $this->assertStringStartsWith('/api/v1/public/logos/'.$this->org->uuid, $url);
        $first = $this->org->fresh()->logo_path;

        $this->app['auth']->forgetGuards();
        $this->get(strtok($url, '?'))->assertOk();

        $this->actingAsUser($this->owner);
        $this->postJson('/api/v1/settings/logo', ['logo' => UploadedFile::fake()->create('x.pdf', 10, 'application/pdf')])->assertJsonValidationErrors('logo');
        $this->travel(2)->seconds();
        $this->postJson('/api/v1/settings/logo', ['logo' => UploadedFile::fake()->image('new.jpg')])->assertOk();
        Storage::disk('local')->assertMissing($first);

        $this->deleteJson('/api/v1/settings/logo')->assertOk()->assertJsonPath('data.logo_url', null);
        $this->get('/api/v1/public/logos/'.$this->org->uuid)->assertNotFound();
    }

    public function test_only_settings_managers_of_the_same_org(): void
    {
        $this->actingAsUser($this->staff($this->org, 'accountant'));
        $this->getJson('/api/v1/settings')->assertForbidden();
        $this->patchJson('/api/v1/settings', ['name' => 'x'])->assertForbidden();

        $other = $this->makeOrganization();
        $this->actingAsUser($this->owner($other));
        $this->patchJson('/api/v1/settings', ['name' => 'Other'])->assertOk();
        $this->assertNotSame('Other', $this->org->fresh()->name);
    }
}
