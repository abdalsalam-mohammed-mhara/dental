<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * Time-based one-time passwords (RFC 6238: SHA-1, 6 digits, 30 seconds), as used by Google
 * Authenticator, Microsoft Authenticator, Authy…
 *
 * - The secret is stored encrypted and only becomes active once a first code proves the app works.
 * - Each code works once (the last accepted time step is remembered).
 * - Recovery codes are shown once and kept as hashes; each works once.
 * - The password step of a sign-in ends with a short-lived challenge, never with a token.
 */
class TwoFactor
{
    protected const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    protected const PERIOD = 30;

    protected const CHALLENGE_MINUTES = 5;

    protected const MAX_ATTEMPTS = 5;

    public function enabled(User $user): bool
    {
        return $user->two_factor_confirmed_at !== null && filled($user->two_factor_secret);
    }

    /** @return array{secret: string, uri: string} */
    public function setup(User $user): array
    {
        $secret = $this->base32(random_bytes(20));
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null, 'two_factor_last_step' => null, 'two_factor_recovery_codes' => null])->save();
        $issuer = rawurlencode(config('app.name'));

        return ['secret' => $secret, 'uri' => "otpauth://totp/{$issuer}:".rawurlencode($user->email)."?secret={$secret}&issuer={$issuer}&algorithm=SHA1&digits=6&period=".self::PERIOD];
    }

    /** @return list<string>|null the recovery codes (shown once), or null when the code is wrong */
    public function confirm(User $user, string $code): ?array
    {
        if (blank($user->two_factor_secret) || ! $this->verifyCode($user, $code)) {
            return null;
        }
        $user->forceFill(['two_factor_confirmed_at' => now()])->save();

        return $this->newRecoveryCodes($user);
    }

    /** @return list<string> */
    public function newRecoveryCodes(User $user): array
    {
        $codes = array_map(fn () => strtolower(Str::random(5).'-'.Str::random(5)), range(1, 8));
        $user->forceFill(['two_factor_recovery_codes' => array_map($this->hash(...), $codes)])->save();

        return $codes;
    }

    public function disable(User $user): void
    {
        $user->forceFill(['two_factor_secret' => null, 'two_factor_recovery_codes' => null, 'two_factor_confirmed_at' => null, 'two_factor_last_step' => null])->save();
    }

    /** A code from the app, or one of the recovery codes. */
    public function verify(User $user, string $code): bool
    {
        $code = strtolower(trim($code));
        if (preg_match('/^\d{3}\s?\d{3}$/', $code)) {
            return $this->verifyCode($user, $code);
        }
        $codes = $user->two_factor_recovery_codes ?? [];
        $hash = $this->hash($code);
        if (! in_array($hash, $codes, true)) {
            return false;
        }
        $user->forceFill(['two_factor_recovery_codes' => array_values(array_diff($codes, [$hash]))])->save();

        return true;
    }

    protected function verifyCode(User $user, string $code): bool
    {
        $code = preg_replace('/\D/', '', $code);
        $now = intdiv(now()->timestamp, self::PERIOD);
        foreach ([$now, $now - 1, $now + 1] as $step) { // one step of clock drift each way
            if ($step > (int) $user->two_factor_last_step && hash_equals($this->code($user->two_factor_secret, $step), $code)) {
                $user->forceFill(['two_factor_last_step' => $step])->save();

                return true;
            }
        }

        return false;
    }

    public function code(string $secret, ?int $step = null): string
    {
        $step ??= intdiv(now()->timestamp, self::PERIOD);
        $hash = hash_hmac('sha1', pack('J', $step), $this->unbase32($secret), true);
        $offset = ord($hash[19]) & 0x0F;
        $number = unpack('N', substr($hash, $offset, 4))[1] & 0x7FFFFFFF;

        return str_pad((string) ($number % 1000000), 6, '0', STR_PAD_LEFT);
    }

    // ---------------------------------------------------------------- sign-in challenge

    public function challenge(User $user, string $device): string
    {
        $token = Str::random(60);
        Cache::put($this->key($token), ['user_id' => $user->id, 'device' => $device, 'attempts' => 0], now()->addMinutes(self::CHALLENGE_MINUTES));

        return $token;
    }

    /** @return array{user_id: int, device: string}|null the challenge, counting this attempt; null once expired or used up */
    public function attempt(string $token): ?array
    {
        $data = Cache::get($this->key($token));
        if (! $data || $data['attempts'] >= self::MAX_ATTEMPTS) {
            return null;
        }
        $data['attempts']++;
        Cache::put($this->key($token), $data, now()->addMinutes(self::CHALLENGE_MINUTES));

        return $data;
    }

    public function forget(string $token): void
    {
        Cache::forget($this->key($token));
    }

    protected function key(string $token): string
    {
        return 'two-factor:'.hash('sha256', $token);
    }

    protected function hash(string $code): string
    {
        return hash('sha256', $code);
    }

    protected function base32(string $bytes): string
    {
        $bits = implode('', array_map(fn ($c) => str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT), str_split($bytes)));

        return implode('', array_map(fn ($chunk) => self::ALPHABET[bindec(str_pad($chunk, 5, '0'))], str_split($bits, 5)));
    }

    protected function unbase32(string $text): string
    {
        $bits = implode('', array_map(fn ($c) => str_pad(decbin(strpos(self::ALPHABET, $c)), 5, '0', STR_PAD_LEFT), str_split($text)));

        return implode('', array_map(fn ($byte) => chr(bindec($byte)), array_filter(str_split($bits, 8), fn ($b) => strlen($b) === 8)));
    }
}
