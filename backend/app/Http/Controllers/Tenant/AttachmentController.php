<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Patient;
use App\Models\PatientAttachment;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ClinicalAccess;
use App\Services\RecordAccessLog;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * X-rays, photos, reports and papers of a patient (attachments.view / attachments.manage).
 *
 * - Clinical files follow the clinical record: only who may open the patient's record sees them,
 *   limited to his own when the patient chose so. Administrative papers are open to the desk.
 * - Whoever uploaded a file always sees it (the desk scanning an X-ray for the doctor).
 * - Files are on the private disk under a random name and only leave through file(), which checks again.
 */
class AttachmentController extends Controller
{
    protected const MAX_KB = 15360;

    public function __construct(protected ClinicalAccess $access, protected RecordAccessLog $log, protected AuditLogger $audit, protected TenantContext $tenant) {}

    public function index(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('attachments.view');
        $user = $request->user();
        $query = PatientAttachment::with('uploader:id,name')->where('patient_id', $patient->id);
        $clinical = $this->access->canView($user, $patient);
        if ($clinical) {
            $this->log->record($user, $patient, RecordAccessLog::CLINICAL);
        }
        if (! $clinical || ! $this->access->seesFullRecord($user, $patient)) {
            $query->where(fn ($q) => $q->where('category', PatientAttachment::ADMINISTRATIVE)->orWhere('uploaded_by', $user->id));
        }

        return response()->json(['data' => $query->orderByDesc('taken_on')->orderByDesc('id')->get(), 'can' => [
            'upload' => $user->hasPermission('attachments.manage'), 'clinical' => $clinical,
        ]]);
    }

    public function store(Request $request, Patient $patient): JsonResponse
    {
        $this->authorize('attachments.manage');
        $data = $request->validate([
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:'.self::MAX_KB],
            'category' => ['required', Rule::in(PatientAttachment::CATEGORIES)],
            'title' => ['nullable', 'string', 'max:150'],
            'tooth_number' => ['nullable', 'string', 'max:10'],
            'taken_on' => ['nullable', 'date', 'before_or_equal:today'],
        ], [
            'file.mimes' => 'الأنواع المسموحة: JPG وPNG وWEBP وPDF.',
            'file.max' => 'أقصى حجم للملف 15 ميغابايت.',
            'file.uploaded' => 'تعذر رفع الملف: حجمه أكبر مما يسمح به الخادم.',
        ]);

        $file = $request->file('file');
        // extension() comes from the content, not from the name the browser sent.
        $path = $file->storeAs("attachments/{$this->tenant->id()}/{$patient->id}", Str::uuid().'.'.$file->extension(), 'local');
        abort_unless($path, 500, 'تعذر حفظ الملف.');

        $attachment = new PatientAttachment([...collect($data)->except('file')->all(), 'patient_id' => $patient->id]);
        $attachment->taken_on ??= now($this->tenant->organization()->timezone ?: null)->toDateString();
        $attachment->forceFill([
            'uploaded_by' => $request->user()->id, 'path' => $path, 'size' => $file->getSize(), 'mime' => $file->getMimeType(),
            'original_name' => Str::limit(basename(str_replace('\\', '/', $file->getClientOriginalName())), 200, ''),
        ])->save();
        $this->audit->log('attachment.uploaded', $attachment, $patient->file_number, [], ['category' => $attachment->category, 'patient_id' => $patient->id]);

        return response()->json(['data' => $attachment->load('uploader:id,name')], 201);
    }

    public function file(Request $request, PatientAttachment $attachment): Response
    {
        $this->authorize('attachments.view');
        abort_unless($this->visible($request->user(), $attachment), 404);
        abort_unless(Storage::disk('local')->exists($attachment->path), 404, 'الملف غير موجود على الخادم.');

        return Storage::disk('local')->response($attachment->path, $attachment->original_name, [
            'Content-Type' => $attachment->mime,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; sandbox",
        ]);
    }

    /** Archived, not erased: the file stays on the server with the rest of the medical history. */
    public function destroy(Request $request, PatientAttachment $attachment): JsonResponse
    {
        $this->authorize('attachments.manage');
        $user = $request->user();
        abort_unless($this->visible($user, $attachment), 404);
        abort_unless($attachment->uploaded_by === $user->id || $user->hasPermission('medical_records.view_all'), 403, 'يحذف المرفق من رفعه أو مدير المؤسسة.');
        $attachment->delete();
        $this->audit->log('attachment.deleted', $attachment, $attachment->original_name, [], ['patient_id' => $attachment->patient_id]);

        return response()->json(['message' => 'تم حذف المرفق.']);
    }

    protected function visible(User $user, PatientAttachment $attachment): bool
    {
        if (! $attachment->isClinical() || $attachment->uploaded_by === $user->id) {
            return true;
        }
        $patient = $attachment->patient;

        return $patient && $this->access->canView($user, $patient) && $this->access->seesFullRecord($user, $patient);
    }
}
