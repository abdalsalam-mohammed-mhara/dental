<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Models\User;
use App\Services\AuditLogger;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Staff side of the patient portal: invite a patient (one-time activation link), see the
 * account state, revoke access. Staff never set or see the patient's password.
 */
class PatientPortalController extends Controller
{
    public const INVITE_DAYS = 7;

    public function __construct(protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function show(Patient $patient): JsonResponse
    {
        $this->authorize('patients.view');

        return response()->json(['data' => $this->state($patient)]);
    }

    public function invite(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('patients.update');
        $account = $this->account($patient);
        $data = $request->validate([
            'email' => ['required', 'email', 'max:150', Rule::unique('users', 'email')->ignore($account?->id)],
        ]);

        $token = Str::random(48);
        DB::transaction(function () use ($patient, $account, $data, $token, $request) {
            if (! $account) {
                $account = new User(['name' => trim("{$patient->first_name} {$patient->last_name}"), 'email' => $data['email']]);
                $account->user_type = User::TYPE_PATIENT;
                $account->organization_id = $this->tenant->id();
                // Unusable until the patient activates the link and chooses a password.
                $account->password = Str::random(64);
                $account->is_active = false;
                $account->save();
                $patient->forceFill(['user_id' => $account->id])->save();
            } else {
                $account->forceFill(['email' => $data['email']])->save();
            }

            DB::table('portal_invites')->where('user_id', $account->id)->whereNull('used_at')->delete();
            DB::table('portal_invites')->insert([
                'organization_id' => $this->tenant->id(),
                'user_id' => $account->id,
                'token_hash' => hash('sha256', $token),
                'expires_at' => now()->addDays(self::INVITE_DAYS),
                'created_by' => $request->user()->id,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });
        $this->audit->log('patient.portal_invited', $patient, $data['email']);

        // The token is returned once; only its hash is stored.
        return response()->json(['data' => [...$this->state($patient->refresh()), 'token' => $token]], 201);
    }

    public function revoke(Patient $patient): JsonResponse
    {
        $this->authorize('patients.update');
        $account = $this->account($patient);
        abort_unless($account, 404, 'لا يوجد حساب بوابة لهذا المريض.');

        DB::transaction(function () use ($account) {
            $account->forceFill(['is_active' => false])->save();
            $account->tokens()->delete();
            DB::table('portal_invites')->where('user_id', $account->id)->whereNull('used_at')->delete();
        });
        $this->audit->log('patient.portal_revoked', $patient, $account->email);

        return response()->json(['data' => $this->state($patient)]);
    }

    protected function account(Patient $patient): ?User
    {
        return $patient->user_id
            ? User::whereKey($patient->user_id)->where('user_type', User::TYPE_PATIENT)->where('organization_id', $this->tenant->id())->first()
            : null;
    }

    protected function state(Patient $patient): array
    {
        $account = $this->account($patient);
        $invite = $account ? DB::table('portal_invites')->where('user_id', $account->id)->whereNull('used_at')
            ->where('expires_at', '>', now())->orderByDesc('id')->first() : null;

        return [
            'has_account' => (bool) $account,
            'email' => $account?->email,
            'is_active' => (bool) $account?->is_active,
            'activated' => $account ? DB::table('portal_invites')->where('user_id', $account->id)->whereNotNull('used_at')->exists() : false,
            'last_login_at' => $account?->last_login_at?->toIso8601String(),
            'invite_expires_at' => $invite ? Carbon::parse($invite->expires_at)->toIso8601String() : null,
        ];
    }
}
