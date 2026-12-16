<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use RuntimeException;

/**
 * Sends one short message to a patient by WhatsApp, SMS or email. Credentials belong to the
 * operator (.env); a channel without them is not ready and refuses to send. Throws on failure.
 */
class Messenger
{
    /** @return array{whatsapp: bool, sms: bool, email: bool} */
    public function ready(): array
    {
        $sms = config('services.sms');

        return [
            'whatsapp' => filled(config('services.whatsapp.token')) && filled(config('services.whatsapp.phone_number_id')) && filled(config('services.whatsapp.template')),
            'sms' => match ($sms['driver']) {
                'twilio' => filled($sms['twilio']['sid']) && filled($sms['twilio']['token']) && filled($sms['from']),
                'http' => filled($sms['http']['url']),
                default => false,
            },
            'email' => ! in_array(config('mail.default'), ['log', null], true),
        ];
    }

    /** @param list<string> $variables the template variables (WhatsApp sends the approved template, not free text) */
    public function send(string $channel, string $to, string $text, array $variables, string $subject): void
    {
        if (! ($this->ready()[$channel] ?? false)) {
            throw new RuntimeException("Channel {$channel} is not configured on the server.");
        }
        match ($channel) {
            'whatsapp' => $this->whatsapp($to, $variables),
            'sms' => $this->sms($to, $text),
            'email' => Mail::raw($text, fn ($message) => $message->to($to)->subject($subject)),
        };
    }

    protected function whatsapp(string $to, array $variables): void
    {
        $c = config('services.whatsapp');
        Http::withToken($c['token'])->timeout(15)->post("https://graph.facebook.com/{$c['version']}/{$c['phone_number_id']}/messages", [
            'messaging_product' => 'whatsapp', 'to' => $to, 'type' => 'template',
            'template' => [
                'name' => $c['template'], 'language' => ['code' => $c['language']],
                'components' => [['type' => 'body', 'parameters' => array_map(fn ($v) => ['type' => 'text', 'text' => $v], $variables)]],
            ],
        ])->throw();
    }

    protected function sms(string $to, string $text): void
    {
        $c = config('services.sms');
        if ($c['driver'] === 'twilio') {
            Http::withBasicAuth($c['twilio']['sid'], $c['twilio']['token'])->timeout(15)->asForm()
                ->post("https://api.twilio.com/2010-04-01/Accounts/{$c['twilio']['sid']}/Messages.json", ['To' => "+{$to}", 'From' => $c['from'], 'Body' => $text])->throw();

            return;
        }
        Http::withToken((string) $c['http']['key'])->timeout(15)->post($c['http']['url'], ['to' => $to, 'message' => $text, 'sender' => $c['from']])->throw();
    }
}
