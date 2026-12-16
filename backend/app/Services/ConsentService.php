<?php

namespace App\Services;

use App\Models\ConsentTemplate;
use App\Models\Patient;
use App\Models\PatientConsent;
use App\Models\User;
use App\Support\Tenancy\BranchContext;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Consent forms signed on the clinic's screen.
 *
 * The form keeps a copy of the exact text shown, the drawn signature, who collected it, when and
 * from which device, and a fingerprint of text + signature: intact() tells whether any of it was
 * changed afterwards. A signed form is never edited; it can only be revoked with a reason.
 */
class ConsentService
{
    protected const MAX_SIGNATURE_BYTES = 300_000;

    /** Starting points a clinic can load and edit. They are drafts, not legal advice. */
    public const STARTERS = [
        ['title' => 'إقرار موافقة على العلاج', 'body' => "أقر أنا الموقع أدناه، بصفتي المريض {patient} أو ولي أمره، بأن الطبيب {doctor} في {clinic} شرح لي حالتي والإجراء المقترح ({procedure}) والبدائل المتاحة والمخاطر المحتملة، وأنه أجاب عن أسئلتي.\n\nأوافق على إجراء العلاج المذكور، وأتعهد بالإفصاح عن أي حساسية أو مرض مزمن أو دواء أتناوله.\n\nالتاريخ: {date}"],
        ['title' => 'إقرار موافقة على خلع الأسنان', 'body' => "أقر بأن الطبيب {doctor} شرح لي ضرورة الخلع ({procedure}) وبدائله، والمضاعفات المحتملة ومنها: النزيف والتورم والألم والالتهاب وتأثر الأعصاب القريبة والحاجة إلى إجراء إضافي.\n\nأوافق على الإجراء وعلى التخدير الموضعي، وسألتزم بتعليمات ما بعد الخلع.\n\nالمريض: {patient} — التاريخ: {date}"],
        ['title' => 'إقرار موافقة على زراعة الأسنان', 'body' => "أقر بأن الطبيب {doctor} شرح لي خطوات الزراعة ({procedure}) ومدتها وتكلفتها، واحتمال عدم التحام الزرعة أو الحاجة إلى إعادة الإجراء أو ترقيع العظم، وأثر التدخين والأمراض المزمنة على النتيجة.\n\nأوافق على الإجراء وعلى مواعيد المتابعة اللازمة له.\n\nالمريض: {patient} — التاريخ: {date}"],
        ['title' => 'إقرار موافقة على التصوير', 'body' => "أوافق على أن تلتقط {clinic} صوراً لحالتي قبل العلاج وبعده وتحفظها في ملفي الطبي لأغراض العلاج والمتابعة.\n\nلا يشمل هذا الإقرار نشر الصور أو عرضها خارج العيادة.\n\nالمريض: {patient} — التاريخ: {date}"],
    ];

    public function __construct(
        protected TenantContext $tenant,
        protected BranchContext $branches,
        protected DocumentNumbers $numbers,
        protected AuditLogger $audit,
    ) {}

    /** The text with the patient's, doctor's and clinic's details filled in. @return array{title: string, body: string} */
    public function render(ConsentTemplate $template, Patient $patient, ?User $doctor, ?string $procedure): array
    {
        $org = $this->tenant->organization();

        return ['title' => $template->title, 'body' => strtr($template->body, [
            '{patient}' => trim($patient->first_name.' '.$patient->last_name),
            '{doctor}' => $doctor?->name ?? '—',
            '{procedure}' => $procedure ?: '—',
            '{clinic}' => $org->name,
            '{date}' => now($org->timezone ?: null)->format('Y-m-d'),
        ])];
    }

    /** @param array{procedure?: ?string, signer_name: string, signer_relation: string, signature: string} $data */
    public function sign(ConsentTemplate $template, Patient $patient, ?User $doctor, array $data, Request $request): PatientConsent
    {
        $png = $this->signature($data['signature']);
        $text = $this->render($template, $patient, $doctor, $data['procedure'] ?? null);
        $path = "consents/{$this->tenant->id()}/".Str::uuid().'.png';
        if (! Storage::disk('local')->put($path, $png)) {
            abort(500, 'تعذر حفظ التوقيع.');
        }

        return DB::transaction(function () use ($template, $patient, $doctor, $data, $request, $text, $path, $png) {
            $consent = PatientConsent::create([
                ...$text,
                'branch_id' => $this->branches->defaultBranchId(),
                'patient_id' => $patient->id,
                'consent_template_id' => $template->id,
                'doctor_id' => $doctor?->id,
                'collected_by' => $request->user()->id,
                'number' => $this->numbers->next('consent', 'CNS'),
                'procedure' => $data['procedure'] ?? null,
                'signer_name' => $data['signer_name'],
                'signer_relation' => $data['signer_relation'],
                'signature_path' => $path,
                'content_hash' => $this->fingerprint($text['title'], $text['body'], $data['signer_name'], $png),
                'signed_at' => now(),
                'ip_address' => $request->ip(),
                'user_agent' => Str::limit((string) $request->userAgent(), 250, ''),
            ]);
            $this->audit->log('consent.signed', $consent, $consent->number, [], ['patient_id' => $patient->id, 'title' => $consent->title]);

            return $consent;
        });
    }

    public function revoke(PatientConsent $consent, string $reason): PatientConsent
    {
        if ($consent->status === 'revoked') {
            throw ValidationException::withMessages(['reason' => 'هذا الإقرار ملغى بالفعل.']);
        }
        $consent->forceFill(['status' => 'revoked', 'revoked_at' => now(), 'revoke_reason' => $reason])->save();
        $this->audit->log('consent.revoked', $consent, $consent->number, [], ['reason' => $reason]);

        return $consent;
    }

    /** @return array{signature: ?string, intact: bool} */
    public function proof(PatientConsent $consent): array
    {
        $png = Storage::disk('local')->get($consent->signature_path);

        return [
            'signature' => $png ? 'data:image/png;base64,'.base64_encode($png) : null,
            'intact' => $png !== null && hash_equals($consent->content_hash, $this->fingerprint($consent->title, $consent->body, $consent->signer_name, $png)),
        ];
    }

    protected function fingerprint(string $title, string $body, string $signer, string $png): string
    {
        return hash('sha256', json_encode([$title, $body, $signer, hash('sha256', $png)], JSON_UNESCAPED_UNICODE));
    }

    /** The drawn signature comes as a PNG data URL from the canvas. */
    protected function signature(string $dataUrl): string
    {
        $png = str_starts_with($dataUrl, 'data:image/png;base64,') ? base64_decode(substr($dataUrl, 22), true) : false;
        $size = $png ? @getimagesizefromstring($png) : false;
        if (! $size || $size[2] !== IMAGETYPE_PNG || strlen($png) > self::MAX_SIGNATURE_BYTES) {
            throw ValidationException::withMessages(['signature' => 'التوقيع غير صالح. امسحه ووقّع من جديد.']);
        }

        return $png;
    }
}
