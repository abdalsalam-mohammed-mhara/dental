<?php

namespace Tests\Feature;

use App\Models\LoginActivity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
    }

    public function test_staff_login_returns_token_with_modules_and_permissions(): void
    {
        $org = $this->makeOrganization('dental_clinic');
        $owner = $this->owner($org);

        $res = $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'Password123', 'device_name' => 'test'])
            ->assertOk()
            ->assertJsonPath('context.account_type', 'staff')
            ->assertJsonPath('context.organization.type', 'dental_clinic')
            ->assertJsonPath('context.organization.subscription_valid', true);

        $this->assertContains('dental_chart', $res->json('context.modules'));
        $this->assertNotContains('inpatient', $res->json('context.modules'));
        $this->assertContains('patients.delete', $res->json('context.permissions'));
        $this->assertNotContains('inpatient.manage', $res->json('context.permissions'));

        $this->withToken($res->json('token'))->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.email', $owner->email);
    }

    public function test_wrong_password_is_rejected_and_recorded(): void
    {
        $owner = $this->owner($this->makeOrganization());

        $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'wrong'])->assertStatus(422);

        $this->assertDatabaseHas('login_activities', ['email' => $owner->email, 'successful' => false]);
    }

    public function test_disabled_account_cannot_login(): void
    {
        $owner = $this->owner($this->makeOrganization());
        $owner->forceFill(['is_active' => false])->save();

        $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'Password123'])->assertStatus(422);
    }

    public function test_login_is_rate_limited(): void
    {
        foreach (range(1, 5) as $i) {
            $this->postJson('/api/v1/auth/login', ['email' => 'x@y.test', 'password' => 'nope'])->assertStatus(422);
        }
        $this->postJson('/api/v1/auth/login', ['email' => 'x@y.test', 'password' => 'nope'])->assertStatus(429);
        $this->assertSame(5, LoginActivity::count());
    }

    public function test_logout_revokes_token(): void
    {
        $owner = $this->owner($this->makeOrganization());
        $token = $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'Password123'])->json('token');

        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertSame(0, $owner->tokens()->count());
    }
}
