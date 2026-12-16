<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\Organization;
use App\Models\Patient;
use App\Models\PatientConsent;
use App\Models\Payment;
use App\Models\Prescription;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Mpdf\Config\ConfigVariables;
use Mpdf\Mpdf;
use Mpdf\Output\Destination;

/**
 * Arabic (right-to-left) PDF documents with the organization's letterhead.
 * Callers authorize first; this class only draws. Views are in resources/views/pdf and Blade
 * escapes everything people typed.
 */
class PdfService
{
    public function __construct(protected TenantContext $tenant, protected BillingService $billing, protected ConsentService $consents) {}

    public function invoice(Invoice $invoice): Response
    {
        $invoice->load(['items', 'patient', 'doctor:id,name', 'allocations.payment', 'activeClaim.company']);

        return $this->render('invoice', ['invoice' => $invoice], $invoice->number);
    }

    public function receipt(Payment $payment): Response
    {
        $payment->load(['patient', 'receiver:id,name', 'allocations.invoice:id,number']);

        return $this->render('receipt', ['payment' => $payment], $payment->number);
    }

    public function prescription(Prescription $prescription): Response
    {
        $prescription->load(['patient', 'doctor:id,name', 'items']);

        return $this->render('prescription', ['rx' => $prescription], $prescription->number);
    }

    public function consent(PatientConsent $consent): Response
    {
        $consent->load(['patient', 'doctor:id,name', 'collector:id,name']);

        return $this->render('consent', ['consent' => $consent, 'proof' => $this->consents->proof($consent)], $consent->number);
    }

    public function statement(Patient $patient, ?string $from, ?string $to): Response
    {
        return $this->render('statement', [
            'patient' => $patient, 'statement' => $this->billing->statement($patient, $from, $to), 'from' => $from, 'to' => $to,
        ], "statement-{$patient->file_number}");
    }

    protected function render(string $view, array $data, string $name): Response
    {
        $org = $this->tenant->organization();
        $tz = $org->timezone ?: config('app.timezone');
        $html = view("pdf.{$view}", [
            ...$data,
            'org' => $org,
            'logo' => $this->logo($org),
            'money' => fn ($v) => number_format((float) $v, 2).' '.($org->currency === 'LYD' ? 'د.ل' : $org->currency),
            'date' => fn ($v, bool $time = false) => $v ? CarbonImmutable::parse($v)->setTimezone($tz)->format($time ? 'Y-m-d H:i' : 'Y-m-d') : '—',
            'person' => fn (?Patient $p) => trim($p?->first_name.' '.$p?->last_name),
        ])->render();

        $temp = storage_path('framework/cache/mpdf');
        File::ensureDirectoryExists($temp);
        $pdf = new Mpdf([
            'mode' => 'utf-8', 'format' => 'A4', 'tempDir' => $temp,
            'fontDir' => (new ConfigVariables)->getDefaults()['fontDir'],
            'default_font' => 'xbriyaz', 'default_font_size' => 10.5,
            'margin_top' => 14, 'margin_bottom' => 18, 'margin_left' => 14, 'margin_right' => 14,
        ]);
        $pdf->SetDirectionality('rtl');
        $pdf->SetTitle($name);
        $pdf->SetCreator(config('app.name'));
        $pdf->SetHTMLFooter(view('pdf.footer', ['org' => $org])->render());
        $pdf->WriteHTML($html);

        return response($pdf->Output('', Destination::STRING_RETURN), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'inline; filename="'.preg_replace('/[^\w.-]+/', '_', $name).'.pdf"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    protected function logo(Organization $org): ?string
    {
        $disk = Storage::disk('local');
        if (! $org->logo_path || ! $disk->exists($org->logo_path)) {
            return null;
        }

        return 'data:'.$disk->mimeType($org->logo_path).';base64,'.base64_encode($disk->get($org->logo_path));
    }
}
