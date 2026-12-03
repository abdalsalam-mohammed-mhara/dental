<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Payment;
use App\Services\BillingService;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Home screen of the organization app. Every staff member gets one, but each block is
 * included only when the user holds the permission (and the module) behind it:
 * a doctor sees their own day, an accountant sees money, an owner sees everything.
 */
class DashboardController extends Controller
{
    public function __invoke(Request $request, TenantContext $tenant): JsonResponse
    {
        $user = $request->user();
        $org = $tenant->organization();
        $tz = $org->timezone ?: config('app.timezone');
        $now = CarbonImmutable::now($tz);
        $dayStart = $now->startOfDay()->utc();
        $dayEnd = $now->endOfDay()->utc();
        $monthStart = $now->startOfMonth()->utc();

        $out = ['timezone' => $tz, 'date' => $now->toDateString()];

        if ($user->hasPermission('appointments.view')) {
            $base = fn () => Appointment::query()
                ->when(! $user->hasPermission('appointments.manage'), fn ($q) => $q->where('doctor_id', $user->id))
                ->whereBetween('starts_at', [$dayStart, $dayEnd]);

            $out['appointments_today'] = [
                'total' => $base()->whereNotIn('status', Appointment::RELEASED)->count(),
                'by_status' => $base()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status'),
                'next' => $base()->active()->where('ends_at', '>=', now())->orderBy('starts_at')->limit(8)
                    ->with(['patient:id,file_number,first_name,last_name', 'doctor:id,name', 'service:id,name'])->get(),
                'scope' => $user->hasPermission('appointments.manage') ? 'all' : 'own',
            ];
        }

        $branch = app(BranchContext::class)->current();
        $patients = fn () => Patient::query()->when($branch, fn ($q) => $q->where('branch_id', $branch));

        if ($user->hasPermission('patients.view')) {
            $out['patients'] = [
                // Patients registered in the current branch (patient files themselves are shared).
                'total' => $patients()->count(),
                'new_this_month' => $patients()->where('created_at', '>=', $monthStart)->count(),
            ];
        }

        if ($user->hasPermission('invoices.view')) {
            $valid = fn () => Payment::where('status', 'valid');
            $open = Invoice::whereIn('status', [Invoice::STATUS_UNPAID, Invoice::STATUS_PARTIAL]);

            $daily = $valid()->where('paid_at', '>=', $now->subDays(29)->startOfDay()->utc())->get(['paid_at', 'amount'])
                ->groupBy(fn ($p) => $p->paid_at->setTimezone($tz)->toDateString())
                ->map(fn ($g) => BillingService::cents($g->sum('amount')));

            $out['finance'] = [
                'collected_today' => BillingService::money(BillingService::cents($valid()->whereBetween('paid_at', [$dayStart, $dayEnd])->sum('amount'))),
                'collected_this_month' => BillingService::money(BillingService::cents($valid()->where('paid_at', '>=', $monthStart)->sum('amount'))),
                'invoiced_this_month' => BillingService::money(BillingService::cents(Invoice::where('status', '!=', Invoice::STATUS_VOID)->where('issued_at', '>=', $monthStart)->sum('total'))),
                'outstanding' => BillingService::money(BillingService::cents((clone $open)->sum('total')) - BillingService::cents((clone $open)->sum('paid_amount'))),
                'open_invoices' => (clone $open)->count(),
                'daily' => collect(range(29, 0))->map(function ($i) use ($now, $daily) {
                    $d = $now->subDays($i)->toDateString();

                    return ['date' => $d, 'total' => BillingService::money($daily[$d] ?? 0)];
                })->all(),
            ];
        }

        return response()->json($out);
    }
}
