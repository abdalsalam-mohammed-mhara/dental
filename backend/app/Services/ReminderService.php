<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\AppointmentReminder;
use App\Models\Organization;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Str;
use Throwable;

/**
 * Appointment reminders. A message carries only the patient's name, the clinic and the time:
 * never the doctor's specialty, the service or anything medical.
 *
 * - For each configured time (e.g. 24 h and 2 h before) a patient gets one message per channel.
 * - Booked later than that time? That reminder is skipped. Server was down? Only the nearest is sent.
 * - A failed message is tried three times while the appointment is still ahead.
 */
class ReminderService
{
    public const DEFAULT_TEMPLATE = 'مرحباً {patient}، نذكّرك بموعدك في {clinic} يوم {date} الساعة {time}. للتأجيل أو الإلغاء يرجى الاتصال بالعيادة.';

    protected const MAX_ATTEMPTS = 3;

    public function __construct(protected TenantContext $tenant, protected Messenger $messenger) {}

    /** @return array{sent: int, failed: int} */
    public function sendDue(Organization $org): array
    {
        return $this->tenant->forOrganization($org, function () use ($org) {
            $result = ['sent' => 0, 'failed' => 0];
            $settings = $org->setting('reminders');
            $channels = array_values(array_filter($settings['channels'], fn ($c) => $this->messenger->ready()[$c] ?? false));
            if (! $settings['enabled'] || ! $channels || ! $org->hasModule('appointments')) {
                return $result;
            }
            $hours = collect($settings['hours_before'])->map(fn ($h) => (int) $h)->sort()->values();

            Appointment::with('patient:id,first_name,last_name,phone,email')->whereIn('status', ['scheduled', 'confirmed'])
                ->whereBetween('starts_at', [now(), now()->addHours($hours->max())])
                ->chunkById(200, function ($appointments) use ($org, $channels, $hours, &$result) {
                    foreach ($appointments as $appointment) {
                        $left = now()->diffInMinutes($appointment->starts_at);
                        $due = $hours->first(fn ($h) => $left <= $h * 60); // the nearest one that has come
                        if ($due === null || $appointment->created_at->gt($appointment->starts_at->subHours($due))) {
                            continue;
                        }
                        foreach ($channels as $channel) {
                            $sent = $this->remind($org, $appointment, $channel, $due);
                            if ($sent !== null) {
                                $result[$sent ? 'sent' : 'failed']++;
                            }
                        }
                    }
                });

            return $result;
        });
    }

    /** true = sent, false = failed now, null = nothing to do. */
    protected function remind(Organization $org, Appointment $appointment, string $channel, int $hours): ?bool
    {
        $to = $channel === 'email' ? $appointment->patient?->email : $this->phone($appointment->patient?->phone, $org);
        if (! $to) {
            return null;
        }
        $key = ['appointment_id' => $appointment->id, 'channel' => $channel, 'hours_before' => $hours, 'appointment_at' => $appointment->starts_at];
        $reminder = AppointmentReminder::where($key)->first();
        if ($reminder && ($reminder->status !== 'failed' || $reminder->attempts >= self::MAX_ATTEMPTS)) {
            return null;
        }
        try {
            $reminder ??= AppointmentReminder::create($key + ['status' => 'sending']);
        } catch (UniqueConstraintViolationException) {
            return null; // another process is sending it
        }

        try {
            $v = $this->variables($org, $appointment);
            $this->messenger->send($channel, $to, $this->text($org, $appointment), array_values($v), "تذكير بموعدك — {$org->name}");
            $reminder->update(['status' => 'sent', 'sent_at' => now(), 'attempts' => $reminder->attempts + 1, 'error' => null]);

            return true;
        } catch (Throwable $e) {
            // The provider's answer may repeat the phone number: keep the status only.
            $reason = $e instanceof RequestException ? 'HTTP '.$e->response->status() : class_basename($e);
            $reminder->update(['status' => 'failed', 'attempts' => $reminder->attempts + 1, 'error' => Str::limit($reason, 200)]);

            return false;
        }
    }

    public function text(Organization $org, Appointment $appointment): string
    {
        $v = $this->variables($org, $appointment);

        return strtr($org->setting('reminders')['template'] ?: self::DEFAULT_TEMPLATE, array_combine(array_map(fn ($k) => '{'.$k.'}', array_keys($v)), $v));
    }

    /** For the desk: opens WhatsApp with the message ready, sent by hand from the clinic's own number. */
    public function whatsappLink(Organization $org, Appointment $appointment): ?string
    {
        $phone = $this->phone($appointment->patient?->phone, $org);

        return $phone ? "https://wa.me/{$phone}?text=".rawurlencode($this->text($org, $appointment)) : null;
    }

    /** @return array{patient: string, clinic: string, date: string, time: string} */
    protected function variables(Organization $org, Appointment $appointment): array
    {
        $at = CarbonImmutable::instance($appointment->starts_at)->setTimezone($org->timezone ?: config('app.timezone'))->locale('ar');

        return [
            'patient' => trim($appointment->patient?->first_name.' '.$appointment->patient?->last_name),
            'clinic' => $org->name,
            'date' => $at->translatedFormat('l j F'),
            'time' => $at->format('H:i'),
        ];
    }

    /** International digits without "+": 091 234 5678 → 218912345678. */
    public function phone(?string $phone, Organization $org): ?string
    {
        $raw = trim(strtr((string) $phone, array_combine(['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'], range(0, 9))));
        $digits = preg_replace('/\D/', '', $raw);
        $code = $org->setting('phone_country_code');
        $digits = match (true) {
            str_starts_with($raw, '+') => $digits,
            str_starts_with($digits, '00') => substr($digits, 2),
            str_starts_with($digits, '0') => $code.ltrim($digits, '0'),
            str_starts_with($digits, $code) && strlen($digits) >= strlen($code) + 8 => $digits,
            default => $code.$digits,
        };

        return strlen($digits) >= 10 && strlen($digits) <= 15 ? $digits : null;
    }
}
