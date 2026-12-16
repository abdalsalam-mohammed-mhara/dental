<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\AppointmentReminder;
use App\Models\Organization;
use App\Models\Patient;
use App\Models\StaffNotification;
use App\Models\User;
use App\Services\ReminderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class RemindersAndBookingTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $owner;

    protected User $desk;

    protected User $doctor;

    protected int $patientId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-14 08:00:00');
        Http::preventStrayRequests();
        $this->org = $this->makeOrganization('dental_clinic', 'enterprise', ['name' => 'عيادة النور', 'timezone' => 'Africa/Tripoli']);
        $this->org->update(['timezone' => 'Africa/Tripoli']);
        $this->owner = $this->owner($this->org);
        $this->desk = $this->staff($this->org, 'receptionist');
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->patientId = $this->actingAsUser($this->owner)->postJson('/api/v1/patients', ['first_name' => 'علي', 'phone' => '091-234 5678'])->json('data.id');
    }

    protected function turnOnReminders(array $hours = [24, 2]): void
    {
        config(['services.sms' => ['driver' => 'http', 'from' => 'Clinic', 'twilio' => [], 'http' => ['url' => 'https://sms.test/send', 'key' => 'k']]]);
        $this->actingAsUser($this->owner)->patchJson('/api/v1/settings', ['reminders' => ['enabled' => true, 'channels' => ['sms'], 'hours_before' => $hours, 'template' => null]])
            ->assertOk()->assertJsonPath('data.reminder_channels_ready.sms', true)->assertJsonPath('data.reminder_channels_ready.whatsapp', false);
    }

    protected function appointment(string $at): int
    {
        return $this->actingAsUser($this->desk)->postJson('/api/v1/appointments', ['patient_id' => $this->patientId, 'doctor_id' => $this->doctor->id, 'starts_at' => $at])->assertCreated()->json('data.id');
    }

    protected function send(): void
    {
        $this->artisan('reminders:send')->assertSuccessful();
    }

    public function test_each_reminder_goes_out_once_at_its_time(): void
    {
        Http::fake(['sms.test/*' => Http::response(['ok' => true])]);
        $this->turnOnReminders();
        $this->appointment('2026-12-16 10:00'); // Tripoli = 08:00 UTC

        $this->send();
        Http::assertNothingSent(); // 48 hours left

        Carbon::setTestNow('2026-12-15 08:05:00');
        $this->send();
        $this->send();
        Http::assertSentCount(1);
        Http::assertSent(fn ($r) => $r['to'] === '218912345678' && str_contains($r['message'], 'علي') && str_contains($r['message'], '10:00') && str_contains($r['message'], 'عيادة النور'));

        Carbon::setTestNow('2026-12-16 06:30:00');
        $this->send();
        Http::assertSentCount(2);
        $this->assertSame([24, 2], AppointmentReminder::withoutGlobalScopes()->orderBy('id')->pluck('hours_before')->all());
        $this->actingAsUser($this->desk)->getJson('/api/v1/reminders')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_late_bookings_cancelled_visits_and_disabled_clinics_get_nothing(): void
    {
        Http::fake(['sms.test/*' => Http::response([])]);
        $this->turnOnReminders([24]);
        $this->appointment('2026-12-14 15:00'); // booked 5 hours before: the 24 h reminder is skipped
        $cancelled = $this->appointment('2026-12-16 10:00');
        $this->postJson("/api/v1/appointments/{$cancelled}/status", ['status' => 'cancelled', 'reason' => 'x'])->assertOk();
        $this->send();
        Carbon::setTestNow('2026-12-15 08:05:00');
        $this->send();

        $this->appointment('2026-12-17 10:00');
        $this->actingAsUser($this->owner)->patchJson('/api/v1/settings', ['reminders' => ['enabled' => false, 'channels' => ['sms'], 'hours_before' => [24], 'template' => null]])->assertOk();
        Carbon::setTestNow('2026-12-16 08:05:00');
        $this->send();
        Http::assertNothingSent();
    }

    public function test_a_failed_message_is_retried_three_times_without_leaking_the_answer(): void
    {
        Http::fake(['sms.test/*' => Http::response('bad number 218912345678', 400)]);
        $this->turnOnReminders([24]);
        $this->appointment('2026-12-16 10:00');
        Carbon::setTestNow('2026-12-15 08:05:00');
        for ($i = 0; $i < 5; $i++) {
            $this->send();
        }
        Http::assertSentCount(3);
        $this->assertDatabaseHas('appointment_reminders', ['status' => 'failed', 'attempts' => 3, 'error' => 'HTTP 400']);
    }

    public function test_phone_numbers_and_the_manual_whatsapp_link(): void
    {
        $service = app(ReminderService::class);
        foreach (['0912345678', '+218912345678', '00218912345678', '218912345678', '912345678', '٠٩١٢٣٤٥٦٧٨'] as $phone) {
            $this->assertSame('218912345678', $service->phone($phone, $this->org), $phone);
        }
        $this->assertNull($service->phone('123', $this->org));
        $this->assertNull($service->phone(null, $this->org));

        $id = $this->appointment('2026-12-16 10:00');
        $url = $this->getJson("/api/v1/appointments/{$id}/reminder-text")->assertOk()->json('data.whatsapp_url');
        $this->assertStringStartsWith('https://wa.me/218912345678?text=', $url);
    }

    public function test_the_waiting_list_is_told_about_a_freed_slot_and_books_it(): void
    {
        $slot = $this->appointment('2026-12-16 10:00');
        $other = $this->postJson('/api/v1/patients', ['first_name' => 'سالم', 'phone' => '0921111111'])->json('data.id');
        $entry = $this->postJson('/api/v1/waitlist', ['patient_id' => $other, 'doctor_id' => $this->doctor->id, 'period' => 'morning'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/waitlist', ['patient_id' => $other, 'doctor_id' => $this->doctor->id])->assertJsonValidationErrors('patient_id');
        $this->postJson("/api/v1/waitlist/{$entry}/book", ['starts_at' => '2026-12-16 10:00', 'doctor_id' => $this->doctor->id])->assertJsonValidationErrors('starts_at'); // still taken

        $this->postJson("/api/v1/appointments/{$slot}/status", ['status' => 'cancelled', 'reason' => 'ظرف'])->assertOk();
        $this->assertTrue(StaffNotification::withoutGlobalScopes()->where('type', 'waitlist.slot')->where('user_id', $this->desk->id)->exists());

        $this->postJson("/api/v1/waitlist/{$entry}/book", ['starts_at' => '2026-12-16 10:00', 'doctor_id' => $this->doctor->id])->assertCreated();
        $this->postJson("/api/v1/waitlist/{$entry}/book", ['starts_at' => '2026-12-16 12:00', 'doctor_id' => $this->doctor->id])->assertJsonValidationErrors('status');
        $this->getJson('/api/v1/waitlist?filter[status]=waiting')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAsUser($this->doctor)->getJson('/api/v1/waitlist')->assertForbidden();
    }

    public function test_the_patient_books_only_what_the_clinic_offers(): void
    {
        $patientUser = new User(['name' => 'علي', 'email' => 'ali@patient.test', 'password' => 'Password123']);
        $patientUser->forceFill(['user_type' => User::TYPE_PATIENT, 'organization_id' => $this->org->id])->save();
        Patient::withoutGlobalScopes()->whereKey($this->patientId)->update(['user_id' => $patientUser->id]);

        $this->actingAsUser($patientUser)->getJson('/api/v1/portal/booking')->assertForbidden(); // off by default
        $this->actingAsUser($this->owner)->patchJson('/api/v1/settings', ['online_booking' => ['enabled' => true, 'min_notice_hours' => 3, 'max_days_ahead' => 10, 'max_open' => 1]])->assertOk();

        $this->appointmentFor('2026-12-15 10:00');
        $this->actingAsUser($patientUser)->getJson('/api/v1/portal/booking')->assertOk()->assertJsonPath('data.doctors.0.id', $this->doctor->id)->assertJsonMissingPath('data.doctors.0.email');
        $slots = $this->getJson("/api/v1/portal/booking/slots?doctor_id={$this->doctor->id}&date=2026-12-15")->assertOk()->json('data');
        $this->assertNotContains('2026-12-15T08:00:00+00:00', $slots); // taken by someone else
        $this->assertContains('2026-12-15T08:30:00+00:00', $slots);
        // Today at 10:00 clinic time: three hours' notice means nothing before 13:00 (11:00 UTC).
        $this->assertSame('2026-12-14T11:00:00+00:00', $this->getJson("/api/v1/portal/booking/slots?doctor_id={$this->doctor->id}&date=2026-12-14")->json('data.0'));
        $this->assertSame([], $this->getJson("/api/v1/portal/booking/slots?doctor_id={$this->doctor->id}&date=2027-01-15")->json('data'));

        $book = fn (string $at) => $this->postJson('/api/v1/portal/appointments', ['doctor_id' => $this->doctor->id, 'starts_at' => $at]);
        $book('2026-12-15T08:00:00Z')->assertJsonValidationErrors('starts_at');
        $book('2026-12-15T08:40:00Z')->assertJsonValidationErrors('starts_at'); // not a slot
        $book('2026-12-15T23:00:00Z')->assertJsonValidationErrors('starts_at'); // closed
        $id = $book('2026-12-15T08:30:00Z')->assertCreated()->json('data.id');
        $this->assertSame('portal', Appointment::withoutGlobalScopes()->find($id)->source);
        $book('2026-12-15T09:30:00Z')->assertJsonValidationErrors('starts_at'); // one open booking allowed
        $this->assertTrue(StaffNotification::withoutGlobalScopes()->where('type', 'appointment.portal')->where('user_id', $this->desk->id)->exists());
    }

    protected function appointmentFor(string $at): void
    {
        $other = $this->actingAsUser($this->desk)->postJson('/api/v1/patients', ['first_name' => 'سالم'])->json('data.id');
        $this->postJson('/api/v1/appointments', ['patient_id' => $other, 'doctor_id' => $this->doctor->id, 'starts_at' => $at])->assertCreated();
    }

    public function test_settings_are_validated(): void
    {
        $this->actingAsUser($this->owner);
        $this->patchJson('/api/v1/settings', ['reminders' => ['enabled' => true, 'channels' => [], 'hours_before' => [24]]])->assertJsonValidationErrors('reminders.channels');
        $this->patchJson('/api/v1/settings', ['reminders' => ['enabled' => true, 'channels' => ['fax'], 'hours_before' => [24]]])->assertJsonValidationErrors('reminders.channels.0');
        $this->patchJson('/api/v1/settings', ['phone_country_code' => '+218'])->assertJsonValidationErrors('phone_country_code');
        $this->patchJson('/api/v1/settings', ['tax' => ['enabled' => true, 'rate' => 120, 'name' => 'x', 'applies_to' => 'all']])->assertJsonValidationErrors('tax.rate');
        $this->getJson('/api/v1/settings')->assertOk()->assertJsonPath('data.online_booking.enabled', false)->assertJsonPath('data.tax.enabled', false);
    }
}
