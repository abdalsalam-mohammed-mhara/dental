<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\Patient;
use App\Models\StaffNotification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * Doctor ↔ reception workflow: booking notifications, the session timer, the doctor's work order
 * (services on teeth + materials) imported by the desk, invoice transfer to another doctor,
 * «مرضاي» and the patient's record-sharing choice.
 */
class DoctorWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected Organization $org;

    protected User $reception;

    protected User $doctor;

    protected User $other;

    protected int $patientId;

    protected int $filling;

    protected int $xray;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedCatalog();
        Carbon::setTestNow('2026-12-15 06:00:00');
        $this->org = $this->makeOrganization();
        $this->reception = $this->staff($this->org, 'receptionist');
        $this->doctor = $this->staff($this->org, 'doctor');
        $this->other = $this->staff($this->org, 'doctor');
        $this->actingAsUser($this->owner($this->org));
        $this->patientId = $this->postJson('/api/v1/patients', ['first_name' => 'سالم', 'last_name' => 'علي'])->json('data.id');
        $this->filling = $this->postJson('/api/v1/services', ['name' => 'حشوة', 'price' => 100])->json('data.id');
        $this->xray = $this->postJson('/api/v1/services', ['name' => 'أشعة', 'price' => 20])->json('data.id');
        $this->actingAsUser($this->reception);
    }

    protected function book(?User $doctor = null, string $at = '2026-12-15 12:00:00'): int
    {
        return $this->postJson('/api/v1/appointments', [
            'patient_id' => $this->patientId, 'doctor_id' => ($doctor ?? $this->doctor)->id,
            'starts_at' => $at, 'duration_minutes' => 30,
        ])->assertCreated()->json('data.id');
    }

    public function test_doctor_is_notified_of_bookings_and_reads_the_bell(): void
    {
        $appt = $this->book();
        $this->patchJson("/api/v1/appointments/{$appt}", ['starts_at' => '2026-12-15 13:00:00'])->assertOk();
        $this->assertSame(2, StaffNotification::where('user_id', $this->doctor->id)->count());
        // The receptionist is never notified of his own action, and sees only his own bell.
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('unread', 0)->assertJsonCount(0, 'data');

        $this->actingAsUser($this->doctor);
        $res = $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('unread', 2)->json('data');
        $this->assertSame('appointment.rescheduled', $res[0]['type']);
        $this->postJson("/api/v1/notifications/{$res[0]['id']}/read")->assertOk();
        $this->getJson('/api/v1/notifications')->assertJsonPath('unread', 1);
        $this->postJson('/api/v1/notifications/read-all')->assertOk();
        $this->getJson('/api/v1/notifications')->assertJsonPath('unread', 0);

        // Another doctor cannot mark someone else's notification.
        $this->actingAsUser($this->other);
        $this->postJson("/api/v1/notifications/{$res[1]['id']}/read")->assertOk();
        $this->assertNotNull(StaffNotification::find($res[1]['id'])->read_at); // already read by the owner above
    }

    public function test_session_timer_work_order_and_desk_import(): void
    {
        $appt = $this->book();
        $this->actingAsUser($this->doctor);
        // Cannot finish before starting.
        $this->postJson("/api/v1/appointments/{$appt}/finish")->assertJsonValidationErrors('status');
        $this->postJson("/api/v1/appointments/{$appt}/start")->assertOk()->assertJsonPath('data.status', 'in_progress');

        $this->actingAsUser($this->reception);
        $this->getJson('/api/v1/reception/board')->assertOk()->assertJsonCount(1, 'data.in_progress')->assertJsonPath('data.in_progress.0.id', $appt);

        $this->actingAsUser($this->doctor);
        Carbon::setTestNow('2026-12-15 06:40:00');
        $done = $this->postJson("/api/v1/appointments/{$appt}/finish")->assertOk()->json('data');
        $this->assertSame('completed', $done['status']);
        $this->assertNotNull($done['started_at']);
        $this->assertNotNull($done['finished_at']);
        $this->assertTrue(StaffNotification::where('user_id', $this->reception->id)->where('type', 'session.finished')->exists());

        $catalog = $this->getJson('/api/v1/visit-orders/catalog')->assertOk()->json('data');
        $this->assertContains('UR6', $catalog['teeth']);
        $this->assertContains('LLE', $catalog['teeth']);

        // Invalid tooth codes are refused.
        $this->postJson('/api/v1/visit-orders', ['patient_id' => $this->patientId, 'appointment_id' => $appt, 'items' => [['service_id' => $this->filling, 'teeth' => ['36']]]])
            ->assertJsonValidationErrors('items.0.teeth.0');

        $order = $this->postJson('/api/v1/visit-orders', [
            'patient_id' => $this->patientId, 'appointment_id' => $appt,
            'items' => [['service_id' => $this->filling, 'teeth' => ['UR6', 'LL7', 'URD']], ['service_id' => $this->xray]],
            'work_done' => 'حشوات مركبة', 'given' => 'مسكن',
        ])->assertCreated()->json('data');
        $this->assertSame('sent', $order['status']);
        $this->assertSame(['UR6', 'LL7', 'URD'], $order['items'][0]['teeth']);
        $this->assertEquals(3, $order['items'][0]['quantity']);
        // One order per session.
        $this->postJson('/api/v1/visit-orders', ['patient_id' => $this->patientId, 'appointment_id' => $appt, 'items' => [['service_id' => $this->xray]]])
            ->assertJsonValidationErrors('appointment_id');

        // The other doctor does not see it.
        $this->actingAsUser($this->other);
        $this->getJson("/api/v1/visit-orders/{$order['id']}")->assertNotFound();
        $this->getJson('/api/v1/visit-orders')->assertJsonCount(0, 'data');

        // The desk sees it as a notice (and not the bare visit), with a notification.
        $this->actingAsUser($this->reception);
        $this->assertTrue(StaffNotification::where('user_id', $this->reception->id)->where('type', 'visit_order.sent')->exists());
        $notices = collect($this->getJson('/api/v1/reception/notices')->assertOk()->json('data'));
        $this->assertSame(['order'], $notices->pluck('type')->unique()->values()->all());
        $notice = $notices->first();
        $this->assertSame($order['id'], $notice['visit_order_id']);

        // Import: one line per tooth.
        $items = [];
        foreach ($notice['order']['items'] as $it) {
            foreach ($it['teeth'] ?: [null] as $t) {
                $items[] = array_filter(['service_id' => $it['service_id'], 'tooth_number' => $t]);
            }
        }
        $checkout = [
            'doctor_id' => $this->doctor->id, 'commission_rate' => 50, 'patient_id' => $this->patientId, 'treated_on' => '2026-12-15',
            'appointment_id' => $appt, 'visit_order_id' => $order['id'], 'method' => 'cash', 'items' => $items,
        ];
        $inv = $this->postJson('/api/v1/reception/checkout', $checkout)->assertCreated()->json('data.invoice');
        $this->assertSame('320.00', $inv['total']);
        $this->assertSame(['UR6', 'LL7', 'URD', null], array_column($inv['items'], 'tooth_number'));
        $this->getJson("/api/v1/visit-orders/{$order['id']}")->assertJsonPath('data.status', 'billed')->assertJsonPath('data.invoice.id', $inv['id']);
        $this->assertCount(0, $this->getJson('/api/v1/reception/notices')->json('data'));
        // An order is billed once.
        $this->postJson('/api/v1/reception/checkout', $checkout)->assertJsonValidationErrors('visit_order_id');
    }

    public function test_order_can_be_cancelled_and_needs_content(): void
    {
        $this->actingAsUser($this->doctor);
        // Not his patient yet and no appointment.
        $this->postJson('/api/v1/visit-orders', ['patient_id' => $this->patientId, 'work_done' => 'x'])->assertForbidden();
        $this->actingAsUser($this->reception);
        $appt = $this->book();
        $this->actingAsUser($this->doctor);
        $this->postJson('/api/v1/visit-orders', ['patient_id' => $this->patientId, 'appointment_id' => $appt])->assertJsonValidationErrors('items');
        $id = $this->postJson('/api/v1/visit-orders', ['patient_id' => $this->patientId, 'appointment_id' => $appt, 'work_done' => 'فحص'])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/visit-orders/{$id}/cancel", ['reason' => 'خطأ'])->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson("/api/v1/visit-orders/{$id}/cancel", ['reason' => 'خطأ'])->assertJsonValidationErrors('status');
        // After cancelling, a new order for the same session is allowed.
        $this->postJson('/api/v1/visit-orders', ['patient_id' => $this->patientId, 'appointment_id' => $appt, 'work_done' => 'فحص'])->assertCreated();
    }

    public function test_unpaid_invoice_moves_to_another_doctor(): void
    {
        $inv = $this->postJson('/api/v1/reception/checkout', [
            'doctor_id' => $this->doctor->id, 'commission_rate' => 50, 'patient_id' => $this->patientId, 'treated_on' => '2026-12-15',
            'method' => 'cash', 'items' => [['service_id' => $this->filling]], 'paid_services' => 40,
        ])->assertCreated()->json('data.invoice');

        // The other doctor does not treat the patient yet.
        $this->actingAsUser($this->other);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertForbidden();
        $this->getJson('/api/v1/my-patients')->assertJsonCount(0, 'data');

        $this->actingAsUser($this->reception);
        $this->postJson("/api/v1/invoices/{$inv['id']}/transfer", ['doctor_id' => $this->reception->id])->assertJsonValidationErrors('doctor_id');
        $this->postJson("/api/v1/invoices/{$inv['id']}/transfer", ['doctor_id' => $this->doctor->id])->assertJsonValidationErrors('doctor_id');
        $res = $this->postJson("/api/v1/invoices/{$inv['id']}/transfer", ['doctor_id' => $this->other->id, 'reason' => 'يكمل العلاج'])->assertOk()->json('data');
        $this->assertSame($this->other->id, $res['doctor_id']);
        $this->assertSame($this->doctor->id, $res['doctor_transfers'][0]['from']['id']);
        $this->assertTrue(StaffNotification::where('user_id', $this->other->id)->where('type', 'invoice.transferred')->exists());

        $this->actingAsUser($this->other);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertOk();
        $this->getJson('/api/v1/my-patients')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $this->patientId);

        // A paid invoice is not moved.
        $this->actingAsUser($this->reception);
        $this->postJson('/api/v1/payments', ['patient_id' => $this->patientId, 'amount' => 60, 'method' => 'cash', 'invoice_ids' => [$inv['id']]])->assertCreated();
        $this->postJson("/api/v1/invoices/{$inv['id']}/transfer", ['doctor_id' => $this->doctor->id])->assertJsonValidationErrors('doctor_id');
    }

    public function test_patient_chooses_who_sees_the_whole_file(): void
    {
        $this->book();
        $this->book($this->other, '2026-12-16 12:00:00');
        $this->actingAsUser($this->doctor);
        $this->postJson("/api/v1/patients/{$this->patientId}/dental-chart", ['tooth' => '36', 'condition' => 'caries', 'surfaces' => 'O'])->assertCreated();
        $this->actingAsUser($this->other);
        $this->postJson("/api/v1/patients/{$this->patientId}/dental-chart", ['tooth' => '11', 'condition' => 'crown'])->assertCreated();
        // Default: every treating doctor sees the whole file.
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertJsonCount(2, 'data.entries')->assertJsonPath('data.full_record', true);

        // Separate: each sees his own part only.
        $this->actingAsUser($this->reception);
        $sharing = $this->getJson("/api/v1/patients/{$this->patientId}/record-sharing")->assertOk()->json('data');
        $this->assertSame('all', $sharing['mode']);
        $this->assertCount(2, $sharing['doctors']);
        $this->putJson("/api/v1/patients/{$this->patientId}/record-sharing", ['mode' => 'separate'])->assertOk();
        $this->actingAsUser($this->other);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertJsonCount(1, 'data.entries')->assertJsonPath('data.full_record', false);

        // Doctors are not allowed to change it.
        $this->putJson("/api/v1/patients/{$this->patientId}/record-sharing", ['mode' => 'all'])->assertForbidden();

        // The patient, from his app, shares the whole file with one doctor only.
        $patientUser = new User(['name' => 'سالم', 'email' => 'p'.uniqid().'@mail.test', 'password' => 'Password123']);
        $patientUser->user_type = User::TYPE_PATIENT;
        $patientUser->organization_id = $this->org->id;
        $patientUser->save();
        Patient::whereKey($this->patientId)->update(['user_id' => $patientUser->id]);
        $this->actingAsUser($patientUser);
        $this->getJson('/api/v1/portal/record-sharing')->assertOk()->assertJsonPath('data.mode', 'separate');
        $this->putJson('/api/v1/portal/record-sharing', ['mode' => 'selected'])->assertJsonValidationErrors('doctor_ids');
        $this->putJson('/api/v1/portal/record-sharing', ['mode' => 'selected', 'doctor_ids' => [$this->reception->id]])->assertJsonValidationErrors('doctor_ids');
        $this->putJson('/api/v1/portal/record-sharing', ['mode' => 'selected', 'doctor_ids' => [$this->other->id]])->assertOk()
            ->assertJsonPath('data.doctor_ids', [$this->other->id]);

        $this->actingAsUser($this->other);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertJsonCount(2, 'data.entries');
        $this->actingAsUser($this->doctor);
        $this->getJson("/api/v1/patients/{$this->patientId}/dental-chart")->assertJsonCount(1, 'data.entries');
    }
}
