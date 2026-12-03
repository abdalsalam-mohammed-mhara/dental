<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Organization;
use App\Models\OrganizationType;
use App\Models\Plan;
use App\Models\Role;
use App\Models\Subscription;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PlatformOrganizationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
    }

    protected function payload(string $type, string $plan = 'enterprise'): array
    {
        return [
            'name' => 'مصحة الشفاء',
            'organization_type_id' => OrganizationType::where('code', $type)->value('id'),
            'plan_id' => Plan::where('code', $plan)->value('id'),
            'city' => 'Tripoli',
            'owner' => ['name' => 'Dr. Owner', 'email' => 'owner@shifa.test', 'password' => 'Password123'],
        ];
    }

    public function test_super_admin_provisions_a_polyclinic_with_its_own_modules(): void
    {
        $this->actingAsUser($this->platformUser());

        $res = $this->postJson('/api/v1/platform/organizations', $this->payload('polyclinic'))
            ->assertCreated()
            ->assertJsonPath('data.type.code', 'polyclinic')
            ->assertJsonPath('data.subscription.plan.code', 'enterprise')
            ->assertJsonPath('data.users_count', 1)
            ->assertJsonPath('data.branches_count', 1);

        $modules = $res->json('data.modules');
        foreach (['inpatient', 'laboratory', 'pharmacy'] as $m) {
            $this->assertContains($m, $modules);
        }
        $this->assertNotContains('aesthetics', $modules);

        $org = Organization::findOrFail($res->json('data.id'));
        $this->assertSame(count(config('permissions.default_roles')), Role::forOrganization($org->id)->count());
        $this->assertTrue(AuditLog::where('action', 'organization.created')->where('organization_id', $org->id)->exists());

        // The owner can log in and use the organization immediately.
        $this->postJson('/api/v1/auth/login', ['email' => 'owner@shifa.test', 'password' => 'Password123'])
            ->assertOk()->assertJsonPath('context.organization.type', 'polyclinic');
    }

    public function test_beauty_center_on_basic_plan_gets_type_and_plan_intersection(): void
    {
        $this->actingAsUser($this->platformUser());
        $modules = $this->postJson('/api/v1/platform/organizations', $this->payload('beauty_center', 'basic'))->assertCreated()->json('data.modules');

        sort($modules);
        $this->assertSame(['aesthetics', 'finance'], $modules); // basic lacks inventory/assets
    }

    public function test_validation_errors_are_returned(): void
    {
        $this->actingAsUser($this->platformUser());
        $this->postJson('/api/v1/platform/organizations', ['name' => ''])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'organization_type_id', 'plan_id', 'owner.email', 'owner.password']);
    }

    public function test_suspension_blocks_the_organization_without_deleting_data(): void
    {
        $org = $this->makeOrganization();
        $owner = $this->owner($org);

        $this->actingAsUser($this->platformUser());
        $this->postJson("/api/v1/platform/organizations/{$org->id}/suspend", ['reason' => 'عدم السداد'])->assertOk()->assertJsonPath('data.status', 'suspended');

        $this->actingAsUser($owner);
        $this->getJson('/api/v1/branches')->assertStatus(423)->assertJsonPath('code', 'organization_suspended');

        $this->actingAsUser($this->platformUser());
        $this->postJson("/api/v1/platform/organizations/{$org->id}/activate")->assertOk();

        $this->actingAsUser($owner);
        $this->getJson('/api/v1/branches')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_organization_stats_timestamps_are_iso8601_with_offset(): void
    {
        $org = $this->makeOrganization();
        $this->actingAsUser($this->platformUser());
        $this->postJson("/api/v1/platform/organizations/{$org->id}/suspend", ['reason' => 'x'])->assertOk();

        $last = $this->getJson("/api/v1/platform/organizations/{$org->id}")->assertOk()->json('stats.last_activity_at');

        // Raw "Y-m-d H:i:s" strings would be read as browser-local time and shift by the UTC offset.
        $this->assertMatchesRegularExpression('/T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/', $last);
    }

    public function test_expired_subscription_is_blocked_server_side_and_extension_restores_access(): void
    {
        $org = $this->makeOrganization();
        Subscription::where('organization_id', $org->id)->update(['ends_at' => now()->subDay()]);

        $this->actingAsUser($this->owner($org));
        $this->getJson('/api/v1/branches')->assertStatus(402)->assertJsonPath('code', 'subscription_expired');

        $this->actingAsUser($this->platformUser());
        $this->patchJson("/api/v1/platform/organizations/{$org->id}/subscription", ['ends_at' => now()->addMonth()->toDateString()])->assertOk();

        $this->actingAsUser($this->owner($org));
        $this->getJson('/api/v1/branches')->assertOk();
    }

    public function test_renewal_starts_when_current_period_ends_and_payment_gets_invoice_number(): void
    {
        $org = $this->makeOrganization('dental_clinic', 'professional');
        $currentEnd = $org->currentSubscription->ends_at;
        $plan = Plan::where('code', 'professional')->first();

        $this->actingAsUser($this->platformUser());
        $this->postJson("/api/v1/platform/organizations/{$org->id}/subscriptions", ['plan_id' => $plan->id, 'price' => 300])
            ->assertCreated()
            ->assertJsonPath('data.starts_at', $currentEnd->toJSON());

        $this->postJson("/api/v1/platform/organizations/{$org->id}/payments", ['amount' => 300, 'method' => 'bank_transfer'])
            ->assertCreated()->assertJsonPath('data.invoice_number', 'PLT-'.now()->format('Y').'-000001');
        $this->postJson("/api/v1/platform/organizations/{$org->id}/payments", ['amount' => 50, 'method' => 'cash'])
            ->assertJsonPath('data.invoice_number', 'PLT-'.now()->format('Y').'-000002');
    }

    public function test_coupon_discount_is_applied_and_counted(): void
    {
        $this->actingAsUser($this->platformUser());
        $this->postJson('/api/v1/platform/coupons', ['code' => 'LAUNCH20', 'type' => 'percent', 'value' => 20, 'max_uses' => 1])->assertCreated();
        $org = $this->makeOrganization();
        $plan = Plan::where('code', 'basic')->first();

        $this->postJson("/api/v1/platform/organizations/{$org->id}/subscriptions", ['plan_id' => $plan->id, 'price' => 100, 'coupon_code' => 'LAUNCH20'])
            ->assertCreated()->assertJsonPath('data.discount', '20.00');
        $this->postJson("/api/v1/platform/organizations/{$org->id}/subscriptions", ['plan_id' => $plan->id, 'price' => 100, 'coupon_code' => 'LAUNCH20'])
            ->assertUnprocessable()->assertJsonValidationErrors('coupon_code');
    }

    public function test_support_role_cannot_manage_organizations(): void
    {
        $this->actingAsUser($this->platformUser('platform_support'));

        $this->getJson('/api/v1/platform/organizations')->assertOk();
        $this->postJson('/api/v1/platform/organizations', $this->payload('dental_clinic'))->assertForbidden();
        $this->getJson('/api/v1/platform/payments')->assertForbidden();
    }

    public function test_plan_with_subscribers_is_deactivated_not_deleted(): void
    {
        $this->makeOrganization('dental_clinic', 'basic');
        $plan = Plan::where('code', 'basic')->first();

        $this->actingAsUser($this->platformUser());
        $this->deleteJson("/api/v1/platform/plans/{$plan->id}")->assertOk();
        $this->assertFalse($plan->fresh()->is_active);
        $this->assertNull($plan->fresh()->deleted_at);
    }

    public function test_new_plan_with_modules_needs_no_code_change(): void
    {
        $this->actingAsUser($this->platformUser());
        $this->postJson('/api/v1/platform/plans', [
            'code' => 'clinic_plus', 'name_ar' => 'بلس', 'name_en' => 'Plus', 'price' => 150, 'duration_days' => 90,
            'max_users' => 8, 'modules' => ['finance', 'dental_chart', 'insurance'],
        ])->assertCreated();

        $org = $this->makeOrganization('dental_clinic', 'clinic_plus');
        $modules = $org->enabledModuleCodes();
        $this->assertContains('insurance', $modules);
        $this->assertNotContains('inventory', $modules);
    }

    public function test_dashboard_reports_platform_kpis(): void
    {
        $this->makeOrganization('dental_clinic');
        $this->makeOrganization('polyclinic');
        $expired = $this->makeOrganization('beauty_center');
        Subscription::where('organization_id', $expired->id)->update(['ends_at' => now()->subDay()]);

        $this->actingAsUser($this->platformUser());
        $res = $this->getJson('/api/v1/platform/dashboard')->assertOk()
            ->assertJsonPath('kpis.organizations_total', 3)
            ->assertJsonPath('kpis.organizations_active', 2)
            ->assertJsonPath('kpis.subscriptions_expired', 1)
            ->assertJsonPath('kpis.users_total', 3)
            ->assertJsonCount(12, 'series.organizations');

        $byType = collect($res->json('by_type'))->keyBy('code');
        $this->assertSame(1, $byType['polyclinic']['total']);
    }

    public function test_disabling_a_user_revokes_their_tokens(): void
    {
        $owner = $this->owner($this->makeOrganization());
        $owner->createToken('web');

        $this->actingAsUser($this->platformUser());
        $this->patchJson("/api/v1/platform/users/{$owner->id}/active", ['is_active' => false])->assertOk();

        $this->assertSame(0, $owner->tokens()->count());
        $this->assertTrue(AuditLog::where('action', 'user.disabled')->exists());
    }
}
