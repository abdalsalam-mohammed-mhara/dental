<?php

namespace App\Http\Controllers\Portal;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Invoice;
use App\Models\LabOrder;
use App\Models\Patient;
use App\Models\Payment;
use App\Models\Prescription;
use App\Services\AppointmentService;
use App\Services\BillingService;
use App\Services\Notifier;
use App\Services\PdfService;
use App\Services\RecordSharingService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The patient app. Every query is pinned to the signed-in patient's own file (and, through
 * the tenant scope, their organization). Internal staff notes are never returned; lab results
 * only once released (completed).
 */
class PortalController extends Controller
{
    public function __construct(protected TenantContext $tenant) {}

    protected function patient(Request $request): Patient
    {
        $patient = Patient::where('user_id', $request->user()->id)->first();
        abort_unless($patient, 403, 'لا يوجد ملف مريض مرتبط بهذا الحساب.');

        return $patient;
    }

    protected function hasModule(string $code): bool
    {
        return in_array($code, $this->tenant->organization()->enabledModuleCodes(), true);
    }

    public function overview(Request $request, BillingService $billing): JsonResponse
    {
        $patient = $this->patient($request)->load('branch:id,name,phone');
        $summary = $billing->patientSummary($patient);

        return response()->json(['data' => [
            'patient' => $patient->only(['first_name', 'last_name', 'file_number', 'gender', 'date_of_birth', 'phone', 'email', 'blood_type']) + ['branch' => $patient->branch?->only(['name', 'phone'])],
            'balance' => [
                'total_invoiced' => $summary['total_invoiced'], 'total_paid' => $summary['total_paid'],
                'outstanding' => $summary['outstanding'], 'available_credit' => $summary['available_credit'],
            ],
            'upcoming' => $this->appointmentsQuery($patient)->where('starts_at', '>=', now())->whereNotIn('status', Appointment::RELEASED)
                ->orderBy('starts_at')->limit(5)->get()->map(fn ($a) => $this->presentAppointment($a)),
            'features' => [
                'lab' => $this->hasModule('laboratory'), 'prescriptions' => $this->hasModule('pharmacy'),
                'booking' => $this->hasModule('appointments') && $this->tenant->organization()->setting('online_booking')['enabled'],
            ],
        ]]);
    }

    // ---------------- Appointments ----------------

    protected function appointmentsQuery(Patient $patient)
    {
        return Appointment::where('patient_id', $patient->id)->with(['doctor:id,name', 'service:id,name', 'branch:id,name']);
    }

    protected function presentAppointment(Appointment $a): array
    {
        return [
            'id' => $a->id,
            'starts_at' => $a->starts_at->toIso8601String(),
            'ends_at' => $a->ends_at->toIso8601String(),
            'status' => $a->status,
            'doctor' => $a->doctor?->name,
            'service' => $a->service?->name,
            'branch' => $a->branch?->name,
            'can_cancel' => $a->starts_at->isFuture() && in_array($a->status, ['scheduled', 'confirmed'], true),
        ];
    }

    public function appointments(Request $request): JsonResponse
    {
        $list = $this->appointmentsQuery($this->patient($request))->orderByDesc('starts_at')->limit(100)->get();

        return response()->json(['data' => $list->map(fn ($a) => $this->presentAppointment($a))]);
    }

    public function cancelAppointment(Request $request, int $id, AppointmentService $service, Notifier $notifier): JsonResponse
    {
        $patient = $this->patient($request);
        $appointment = Appointment::where('patient_id', $patient->id)->findOrFail($id);
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255']]);

        if (! $this->presentAppointment($appointment)['can_cancel']) {
            throw ValidationException::withMessages(['appointment' => 'لا يمكن إلغاء هذا الموعد من البوابة. تواصل مع العيادة.']);
        }
        $service->changeStatus($appointment, 'cancelled', 'ألغاه المريض من البوابة'.(filled($data['reason'] ?? null) ? ': '.$data['reason'] : ''));

        $notifier->freeSlot($appointment);

        return response()->json(['data' => $this->presentAppointment($appointment->fresh(['doctor:id,name', 'service:id,name', 'branch:id,name']))]);
    }

    // ---------------- Billing ----------------

    public function invoices(Request $request): JsonResponse
    {
        $list = Invoice::where('patient_id', $this->patient($request)->id)->where('status', '!=', Invoice::STATUS_VOID)
            ->with('doctor:id,name')->orderByDesc('issued_at')->limit(200)->get();

        return response()->json(['data' => $list->map(fn ($i) => [
            ...$i->only(['id', 'number', 'subtotal', 'discount', 'tax', 'tax_name', 'tax_rate', 'total', 'paid_amount', 'status']),
            'issued_at' => $i->issued_at?->toIso8601String(),
            'balance' => BillingService::money(BillingService::cents($i->total) - BillingService::cents($i->paid_amount)),
            'doctor' => $i->doctor?->name,
        ])]);
    }

    public function invoice(Request $request, int $id): JsonResponse
    {
        $invoice = Invoice::where('patient_id', $this->patient($request)->id)->where('status', '!=', Invoice::STATUS_VOID)
            ->with(['doctor:id,name', 'items', 'allocations.payment:id,number,paid_at,method,status'])->findOrFail($id);

        return response()->json(['data' => [
            ...$invoice->only(['id', 'number', 'subtotal', 'discount', 'tax', 'tax_name', 'tax_rate', 'total', 'paid_amount', 'status']),
            'issued_at' => $invoice->issued_at?->toIso8601String(),
            'balance' => BillingService::money(BillingService::cents($invoice->total) - BillingService::cents($invoice->paid_amount)),
            'doctor' => $invoice->doctor?->name,
            'items' => $invoice->items->map->only(['description', 'tooth_number', 'quantity', 'unit_price', 'discount', 'total']),
            'payments' => $invoice->allocations->filter(fn ($a) => $a->payment?->status === 'valid')->map(fn ($a) => [
                'number' => $a->payment->number, 'paid_at' => $a->payment->paid_at?->toIso8601String(), 'method' => $a->payment->method, 'amount' => $a->amount,
            ])->values(),
        ]]);
    }

    public function invoicePdf(Request $request, int $id, PdfService $pdf): Response
    {
        return $pdf->invoice(Invoice::where('patient_id', $this->patient($request)->id)->where('status', '!=', Invoice::STATUS_VOID)->findOrFail($id));
    }

    public function payments(Request $request): JsonResponse
    {
        $list = Payment::where('patient_id', $this->patient($request)->id)->where('status', 'valid')->orderByDesc('paid_at')->limit(200)
            ->get(['id', 'number', 'amount', 'method', 'paid_at']);

        return response()->json(['data' => $list->map(fn ($p) => [...$p->only(['id', 'number', 'amount', 'method']), 'paid_at' => $p->paid_at?->toIso8601String()])]);
    }

    // ---------------- Results & prescriptions ----------------

    public function labResults(Request $request): JsonResponse
    {
        abort_unless($this->hasModule('laboratory'), 404);
        $orders = LabOrder::where('patient_id', $this->patient($request)->id)->where('status', 'completed')
            ->with(['items', 'doctor:id,name'])->orderByDesc('completed_at')->limit(100)->get();

        return response()->json(['data' => $orders->map(fn ($o) => [
            'id' => $o->id,
            'number' => $o->number,
            'ordered_at' => $o->ordered_at?->toIso8601String(),
            'completed_at' => $o->completed_at?->toIso8601String(),
            'doctor' => $o->doctor?->name,
            'items' => $o->items->map->only(['name', 'result_value', 'unit', 'reference_range', 'result_flag', 'result_notes']),
        ])]);
    }

    public function prescriptions(Request $request): JsonResponse
    {
        abort_unless($this->hasModule('pharmacy'), 404);
        $list = Prescription::where('patient_id', $this->patient($request)->id)->where('status', '!=', 'cancelled')
            ->with(['items', 'doctor:id,name'])->orderByDesc('id')->limit(100)->get();

        return response()->json(['data' => $list->map(fn ($p) => [
            'id' => $p->id,
            'number' => $p->number,
            'date' => $p->created_at?->toIso8601String(),
            'status' => $p->status,
            'doctor' => $p->doctor?->name,
            'items' => $p->items->map->only(['drug_name', 'dose', 'frequency', 'duration', 'route', 'quantity', 'instructions']),
        ])]);
    }

    // ---------------- Account ----------------

    /** Who sees my whole medical file: every doctor who treated me, each only his own part, or the ones I choose. */
    public function recordSharing(Request $request, RecordSharingService $sharing): JsonResponse
    {
        return response()->json(['data' => $sharing->show($this->patient($request))]);
    }

    public function updateRecordSharing(Request $request, RecordSharingService $sharing): JsonResponse
    {
        $data = $request->validate([
            'mode' => ['required', Rule::in(RecordSharingService::MODES)],
            'doctor_ids' => ['nullable', 'array', 'max:50'],
            'doctor_ids.*' => ['integer'],
        ]);

        return response()->json(['data' => $sharing->update($this->patient($request), $data['mode'], $data['doctor_ids'] ?? [], $request->user())]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'max:100', 'confirmed'],
        ]);
        $user = $request->user();
        if (! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages(['current_password' => 'كلمة المرور الحالية غير صحيحة.']);
        }
        $user->forceFill(['password' => $data['password']])->save();
        // Sign out every other device.
        $user->tokens()->where('id', '!=', $user->currentAccessToken()->id)->delete();

        return response()->json(['message' => 'تم تغيير كلمة المرور.']);
    }
}
