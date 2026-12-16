<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\PatientConsent;
use App\Models\Payment;
use App\Models\Prescription;
use App\Services\PdfService;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** PDF versions of documents, each with the same permission as its page. */
class PdfController extends Controller
{
    public function __construct(protected PdfService $pdf) {}

    public function invoice(Invoice $invoice): Response
    {
        $this->authorize('invoices.view');

        return $this->pdf->invoice($invoice);
    }

    public function receipt(Payment $payment): Response
    {
        $this->authorize('invoices.view');

        return $this->pdf->receipt($payment);
    }

    public function statement(Request $request, Patient $patient): Response
    {
        $this->authorize('invoices.view');
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);

        return $this->pdf->statement($patient, $data['from'] ?? null, $data['to'] ?? null);
    }

    public function prescription(Request $request, Prescription $prescription, PharmacyController $pharmacy): Response
    {
        $pharmacy->show($request, $prescription); // refuses exactly when the prescription's page does

        return $this->pdf->prescription($prescription);
    }

    public function consent(PatientConsent $consent): Response
    {
        $this->authorize('consents.manage');

        return $this->pdf->consent($consent);
    }
}
