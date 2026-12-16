<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\TwoFactor;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class AccountSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        $this->owner = $this->owner($this->makeOrganization());
    }

    protected function login(string $password = 'Password123')
    {
        return $this->postJson('/api/v1/auth/login', ['email' => $this->owner->email, 'password' => $password]);
    }

    /** Turns two-step verification on and returns [secret, recovery codes, bearer token]. */
    protected function enableTwoFactor(): array
    {
        $bearer = $this->login()->assertOk()->json('token');
        $this->withToken($bearer)->postJson('/api/v1/account/two-factor/setup', ['password' => 'wrong'])->assertJsonValidationErrors('password');
        $secret = $this->withToken($bearer)->postJson('/api/v1/account/two-factor/setup', ['password' => 'Password123'])->assertOk()->json('data.secret');
        $codes = $this->withToken($bearer)->postJson('/api/v1/account/two-factor/confirm', ['code' => app(TwoFactor::class)->code($secret)])->assertOk()->json('data.recovery_codes');
        $this->travel(1)->minutes(); // a code works once, so the sign-in below needs the next one
        $this->app['auth']->forgetGuards();
        $this->withoutToken();

        return [$secret, $codes, $bearer];
    }

    public function test_codes_follow_rfc_6238(): void
    {
        $secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
        $this->assertSame('287082', app(TwoFactor::class)->code($secret, intdiv(59, 30)));
        $this->assertSame('081804', app(TwoFactor::class)->code($secret, intdiv(1111111109, 30)));
    }

    public function test_forgotten_password_by_email_link(): void
    {
        Notification::fake();
        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nobody@org.test'])->assertOk();
        Notification::assertNothingSent();

        $token = null;
        $answer = $this->postJson('/api/v1/auth/forgot-password', ['email' => $this->owner->email])->assertOk()->json('message');
        $this->assertSame($answer, $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nobody@org.test'])->json('message'));
        Notification::assertSentTo($this->owner, ResetPassword::class, function (ResetPassword $n) use (&$token) {
            $token = $n->token;
            $this->assertStringContainsString('/reset-password?token=', $n->toMail($this->owner)->actionUrl);

            return true;
        });

        $old = $this->login()->json('token');
        $body = ['email' => $this->owner->email, 'password' => 'NewPassword456', 'password_confirmation' => 'NewPassword456'];
        $this->postJson('/api/v1/auth/reset-password', $body + ['token' => 'bad'])->assertJsonValidationErrors('token');
        $this->postJson('/api/v1/auth/reset-password', $body + ['token' => $token])->assertOk();
        $this->travel(2)->minutes();
        $this->postJson('/api/v1/auth/reset-password', $body + ['token' => $token])->assertJsonValidationErrors('token'); // once only

        $this->assertTrue(Hash::check('NewPassword456', $this->owner->fresh()->password));
        $this->withToken($old)->getJson('/api/v1/me')->assertUnauthorized(); // every device signed out
    }

    public function test_a_disabled_account_gets_no_link(): void
    {
        Notification::fake();
        $this->owner->forceFill(['is_active' => false])->save();
        $this->postJson('/api/v1/auth/forgot-password', ['email' => $this->owner->email])->assertOk();
        Notification::assertNothingSent();
    }

    public function test_staff_change_their_own_password_and_other_devices_are_signed_out(): void
    {
        $here = $this->login()->json('token');
        $this->login();
        $this->assertSame(2, $this->owner->tokens()->count());

        $body = ['password' => 'NewPassword456', 'password_confirmation' => 'NewPassword456'];
        $this->withToken($here)->postJson('/api/v1/account/password', $body + ['current_password' => 'wrong'])->assertJsonValidationErrors('current_password');
        $this->withToken($here)->postJson('/api/v1/account/password', $body + ['current_password' => 'Password123'])->assertOk();
        $this->assertSame(1, $this->owner->tokens()->count());
        $this->withToken($here)->getJson('/api/v1/account/sessions')->assertOk()->assertJsonPath('data.0.current', true);
    }

    public function test_two_step_sign_in_with_the_app_and_with_a_recovery_code(): void
    {
        [$secret, $codes] = $this->enableTwoFactor();
        $this->assertCount(8, $codes);

        $first = $this->login()->assertOk()->assertJsonPath('two_factor', true)->assertJsonMissingPath('token');
        $challenge = $first->json('challenge');
        $code = app(TwoFactor::class)->code($secret);
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $challenge, 'code' => '000000'])->assertJsonValidationErrors('code');
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $challenge, 'code' => $code])->assertOk()->assertJsonStructure(['token', 'user', 'context']);
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $challenge, 'code' => $code])->assertJsonValidationErrors('challenge');

        // The same code does not open a second session; a recovery code opens exactly one.
        $next = $this->login()->json('challenge');
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $next, 'code' => $code])->assertJsonValidationErrors('code');
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $next, 'code' => $codes[0]])->assertOk();
        $this->travel(2)->minutes();
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $this->login()->json('challenge'), 'code' => $codes[0]])->assertJsonValidationErrors('code');
    }

    public function test_a_challenge_dies_after_five_wrong_codes(): void
    {
        [$secret] = $this->enableTwoFactor();
        $challenge = $this->login()->json('challenge');
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/two-factor', ['challenge' => $challenge, 'code' => '000000'])->assertJsonValidationErrors('code');
        }
        $this->travel(61)->seconds(); // past the rate limit, still inside the challenge's life
        $this->postJson('/api/v1/auth/two-factor', ['challenge' => $challenge, 'code' => app(TwoFactor::class)->code($secret)])->assertJsonValidationErrors('challenge');
    }

    public function test_the_operator_can_reset_a_lost_second_factor(): void
    {
        $this->enableTwoFactor();
        $this->actingAsUser($this->owner)->postJson("/api/v1/platform/users/{$this->owner->id}/reset-two-factor")->assertForbidden();
        $this->actingAsUser($this->platformUser())->postJson("/api/v1/platform/users/{$this->owner->id}/reset-two-factor")->assertOk();
        $this->app['auth']->forgetGuards();
        $this->login()->assertOk()->assertJsonStructure(['token']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'user.two_factor_reset']);
    }
}
