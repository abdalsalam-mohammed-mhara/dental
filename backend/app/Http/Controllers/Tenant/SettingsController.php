<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\AppointmentReminder;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Organization;
use App\Models\Payment;
use App\Services\AuditLogger;
use App\Services\Messenger;
use App\Services\ReminderService;
use App\Support\Tenancy\TenantContext;
use DateTimeZone;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * The organization's own settings (settings.manage). Plan, modules, status and subscription stay
 * with the platform; the organization edits its identity, contact details and working preferences.
 */
class SettingsController extends Controller
{
    public const LOGO_DIR = 'logos';

    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function show(): JsonResponse
    {
        $this->authorize('settings.manage');

        return response()->json(['data' => $this->payload($this->tenant->organization())]);
    }

    public function update(Request $request): JsonResponse
    {
        $this->authorize('settings.manage');
        $org = $this->tenant->organization();
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:150'],
            'email' => ['nullable', 'email', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'city' => ['nullable', 'string', 'max:80'],
            'address' => ['nullable', 'string', 'max:255'],
            'locale' => ['sometimes', 'in:ar,en'],
            'timezone' => ['sometimes', 'string', Rule::in(DateTimeZone::listIdentifiers())],
            'currency' => ['sometimes', 'string', 'size:3', 'alpha'],
            'working_hours' => ['sometimes', 'array'],
            'working_hours.start' => ['required_with:working_hours', 'date_format:H:i'],
            'working_hours.end' => ['required_with:working_hours', 'date_format:H:i', 'after:working_hours.start'],
            'invoice_footer' => ['nullable', 'string', 'max:500'],
            'tax_number' => ['nullable', 'string', 'max:50'],
            'phone_country_code' => ['sometimes', 'string', 'regex:/^[1-9]\d{0,3}$/'],
            'reminders' => ['sometimes', 'array:enabled,channels,hours_before,template'],
            'reminders.enabled' => ['required_with:reminders', 'boolean'],
            'reminders.channels' => ['present_with:reminders', 'array', 'max:3'],
            'reminders.channels.*' => ['distinct', Rule::in(AppointmentReminder::CHANNELS)],
            'reminders.hours_before' => ['required_with:reminders', 'array', 'min:1', 'max:3'],
            'reminders.hours_before.*' => ['integer', 'distinct', 'between:1,168'],
            'reminders.template' => ['nullable', 'string', 'max:500'],
            'online_booking' => ['sometimes', 'array:enabled,min_notice_hours,max_days_ahead,max_open'],
            'online_booking.enabled' => ['required_with:online_booking', 'boolean'],
            'online_booking.min_notice_hours' => ['required_with:online_booking', 'integer', 'between:0,168'],
            'online_booking.max_days_ahead' => ['required_with:online_booking', 'integer', 'between:1,180'],
            'online_booking.max_open' => ['required_with:online_booking', 'integer', 'between:1,10'],
            'tax' => ['sometimes', 'array:enabled,rate,name,applies_to'],
            'tax.enabled' => ['required_with:tax', 'boolean'],
            'tax.rate' => ['required_with:tax', 'numeric', 'between:0,100', 'decimal:0,2'],
            'tax.name' => ['required_with:tax', 'string', 'max:50'],
            'tax.applies_to' => ['required_with:tax', 'in:all,services,products'],
        ], [
            'phone_country_code.regex' => 'اكتب رمز الدولة أرقاماً فقط، مثل 218.',
            'reminders.hours_before.required_with' => 'اختر وقتاً واحداً على الأقل للتذكير.',
        ]);
        if (($data['reminders']['enabled'] ?? false) && ! $data['reminders']['channels']) {
            throw ValidationException::withMessages(['reminders.channels' => 'اختر وسيلة إرسال واحدة على الأقل.']);
        }

        if (isset($data['currency'])) {
            $data['currency'] = strtoupper($data['currency']);
            // Amounts are stored without a currency, so changing it would relabel past money.
            if ($data['currency'] !== $org->currency && $this->hasMoney()) {
                abort(422, 'لا يمكن تغيير العملة بعد تسجيل فواتير أو إيصالات أو مصروفات.');
            }
        }

        $original = $org->getAttributes();
        $settings = $org->settings ?? [];
        foreach (['working_hours', 'invoice_footer', 'tax_number', ...array_keys(Organization::SETTING_DEFAULTS)] as $key) {
            if (array_key_exists($key, $data)) {
                $settings[$key] = $data[$key];
                unset($data[$key]);
            }
        }
        $org->fill($data);
        $org->settings = $settings;
        $org->save();
        $this->audit->logChanges('organization.settings_updated', $org, $original);

        return response()->json(['data' => $this->payload($org)]);
    }

    public function uploadLogo(Request $request): JsonResponse
    {
        $this->authorize('settings.manage');
        $request->validate(['logo' => ['required', 'file', 'mimes:png,jpg,jpeg,webp', 'max:1024', 'dimensions:max_width=2000,max_height=2000']]);
        $org = $this->tenant->organization();

        $old = $org->logo_path;
        $path = $request->file('logo')->storeAs(self::LOGO_DIR, $org->uuid.'-'.now()->timestamp.'.'.$request->file('logo')->extension(), 'local');
        $org->forceFill(['logo_path' => $path])->save();
        if ($old && $old !== $path) {
            Storage::disk('local')->delete($old);
        }
        $this->audit->log('organization.logo_updated', $org, null);

        return response()->json(['data' => $this->payload($org)]);
    }

    public function deleteLogo(): JsonResponse
    {
        $this->authorize('settings.manage');
        $org = $this->tenant->organization();
        if ($org->logo_path) {
            Storage::disk('local')->delete($org->logo_path);
            $org->forceFill(['logo_path' => null])->save();
            $this->audit->log('organization.logo_removed', $org, null);
        }

        return response()->json(['data' => $this->payload($org)]);
    }

    /** Public (no login): logos appear on printed invoices and the sign-in screen. Looked up by the org's UUID. */
    public function logo(string $uuid): Response
    {
        $org = Organization::where('uuid', $uuid)->first(['id', 'logo_path']);
        abort_unless($org?->logo_path && Storage::disk('local')->exists($org->logo_path), 404);

        return Storage::disk('local')->response($org->logo_path, null, ['Cache-Control' => 'public, max-age=86400']);
    }

    public static function logoUrl(Organization $org): ?string
    {
        // Relative to the app, so it works behind the dev proxy and on the production origin.
        return $org->logo_path ? '/api/v1/public/logos/'.$org->uuid.'?v='.$org->updated_at?->timestamp : null;
    }

    protected function hasMoney(): bool
    {
        return Invoice::query()->exists() || Payment::query()->exists() || Expense::query()->exists();
    }

    protected function payload(Organization $org): array
    {
        $s = $org->settings ?? [];

        return [
            ...$org->only(['name', 'email', 'phone', 'city', 'address', 'locale', 'timezone', 'currency']),
            'working_hours' => $s['working_hours'] ?? ['start' => '09:00', 'end' => '21:00'],
            'invoice_footer' => $s['invoice_footer'] ?? null,
            'tax_number' => $s['tax_number'] ?? null,
            ...collect(Organization::SETTING_DEFAULTS)->map(fn ($default, $key) => $org->setting($key))->all(),
            // Which channels the server is able to send through (set by the operator in .env).
            'reminder_channels_ready' => app(Messenger::class)->ready(),
            'reminder_default_template' => ReminderService::DEFAULT_TEMPLATE,
            'logo_url' => self::logoUrl($org),
            'currency_locked' => $this->hasMoney(),
        ];
    }
}
