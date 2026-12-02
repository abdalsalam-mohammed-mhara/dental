<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\DentalChartEntry;
use App\Models\Patient;
use App\Models\Service;
use App\Models\TreatmentPlan;
use App\Models\TreatmentPlanItem;
use App\Models\User;
use App\Support\Dental\Teeth;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Dental chart findings and treatment plans.
 *
 * Plan life cycle: draft → accepted (patient agreed, prices frozen) → in_progress (first
 * procedure done) → completed (nothing left planned). Any open plan can be cancelled with a
 * reason; procedures already done stay on record. Money is handled in integer cents.
 */
class DentalService
{
    public function __construct(protected AuditLogger $audit) {}

    // ---------------- Chart ----------------

    public function addFinding(Patient $patient, array $data, User $actor): DentalChartEntry
    {
        $surfaces = $this->surfaces($data['condition'], $data['surfaces'] ?? null, 'surfaces');

        $entry = new DentalChartEntry([
            'patient_id' => $patient->id,
            'tooth' => $data['tooth'],
            'surfaces' => $surfaces,
            'condition' => $data['condition'],
            'notes' => $data['notes'] ?? null,
            'recorded_at' => $data['recorded_at'] ?? now(),
        ]);
        $entry->forceFill(['status' => 'active', 'recorded_by' => $actor->id])->save();
        $this->audit->log('dental_chart.recorded', $entry, "{$entry->tooth} {$entry->condition}", [], $entry->only(['patient_id', 'tooth', 'surfaces', 'condition']));

        return $entry->load('recorder:id,name');
    }

    public function resolveFinding(DentalChartEntry $entry, User $actor): DentalChartEntry
    {
        if ($entry->status !== 'active') {
            throw ValidationException::withMessages(['entry' => 'هذا السجل ليس نشطاً.']);
        }
        $entry->forceFill(['status' => 'resolved', 'resolved_at' => now(), 'resolved_by' => $actor->id])->save();
        $this->audit->log('dental_chart.resolved', $entry, "{$entry->tooth} {$entry->condition}");

        return $entry;
    }

    public function voidFinding(DentalChartEntry $entry, string $reason, User $actor): DentalChartEntry
    {
        if ($entry->status === 'void') {
            throw ValidationException::withMessages(['entry' => 'السجل ملغى مسبقاً.']);
        }
        $old = $entry->status;
        $entry->forceFill(['status' => 'void', 'void_reason' => $reason, 'voided_at' => now(), 'voided_by' => $actor->id])->save();
        $this->audit->log('dental_chart.voided', $entry, $reason, ['status' => $old], ['status' => 'void']);

        return $entry;
    }

    // ---------------- Plans ----------------

    public function createPlan(Patient $patient, array $data, User $actor): TreatmentPlan
    {
        return DB::transaction(function () use ($patient, $data, $actor) {
            $plan = new TreatmentPlan([
                'patient_id' => $patient->id,
                'doctor_id' => $data['doctor_id'] ?? $actor->id,
                'title' => $data['title'],
                'notes' => $data['notes'] ?? null,
            ]);
            $plan->forceFill(['status' => 'draft', 'created_by' => $actor->id])->save();

            foreach ($data['items'] ?? [] as $i => $item) {
                $this->createItem($plan, $item, $actor, "items.$i.");
            }
            $this->audit->log('treatment_plan.created', $plan, $plan->title, [], ['patient_id' => $patient->id, 'items' => count($data['items'] ?? [])]);

            return $plan;
        });
    }

    public function updatePlan(TreatmentPlan $plan, array $data): TreatmentPlan
    {
        $this->assertNotClosed($plan);
        $original = $plan->getAttributes();
        $plan->fill(array_intersect_key($data, array_flip(['title', 'notes', 'doctor_id'])))->save();
        $this->audit->logChanges('treatment_plan.updated', $plan, $original);

        return $plan;
    }

    public function addItem(TreatmentPlan $plan, array $data, User $actor): TreatmentPlanItem
    {
        $this->assertNotClosed($plan);

        return DB::transaction(function () use ($plan, $data, $actor) {
            $item = $this->createItem($plan, $data, $actor);
            $this->audit->log('treatment_plan.item_added', $plan, $item->description, [], $item->only(['tooth', 'price', 'discount']));

            return $item;
        });
    }

    /** Only while the plan is a draft: after acceptance the agreed prices are frozen. */
    public function updateItem(TreatmentPlanItem $item, array $data, User $actor): TreatmentPlanItem
    {
        $plan = $item->plan;
        if ($plan->status !== 'draft') {
            throw ValidationException::withMessages(['plan' => 'لا يمكن تعديل بنود خطة وافق عليها المريض. ألغِ البند وأضف بنداً جديداً.']);
        }
        $merged = array_merge(
            $item->only(['service_id', 'description', 'tooth', 'surfaces', 'phase', 'notes', 'chart_entry_id']),
            ['price' => $item->price, 'discount' => $item->discount],
            $data,
        );
        if (array_key_exists('service_id', $data) && ! array_key_exists('price', $data)) {
            unset($merged['price']); // a new service brings its own price
        }
        if (array_key_exists('service_id', $data) && ! array_key_exists('description', $data)) {
            unset($merged['description']);
        }
        [$fields, $price, $discount] = $this->resolveItem($plan, $merged, $actor);
        $item->fill($fields)->forceFill(['price' => $price, 'discount' => $discount])->save();

        return $item;
    }

    public function deleteItem(TreatmentPlanItem $item): void
    {
        if ($item->plan->status !== 'draft') {
            throw ValidationException::withMessages(['plan' => 'لا يمكن حذف بند من خطة وافق عليها المريض. استخدم إلغاء البند.']);
        }
        $item->delete();
    }

    public function acceptPlan(TreatmentPlan $plan): TreatmentPlan
    {
        if ($plan->status !== 'draft') {
            throw ValidationException::withMessages(['plan' => 'الخطة ليست مسودة.']);
        }
        if (! $plan->items()->where('status', 'planned')->exists()) {
            throw ValidationException::withMessages(['plan' => 'أضف بنداً واحداً على الأقل قبل اعتماد الخطة.']);
        }
        $plan->forceFill(['status' => 'accepted', 'accepted_at' => now()])->save();
        $this->audit->log('treatment_plan.accepted', $plan, $plan->title, ['status' => 'draft'], ['status' => 'accepted', 'total' => $this->totals($plan)['total']]);

        return $plan;
    }

    public function cancelPlan(TreatmentPlan $plan, string $reason): TreatmentPlan
    {
        $this->assertNotClosed($plan);

        return DB::transaction(function () use ($plan, $reason) {
            $old = $plan->status;
            $plan->items()->where('status', 'planned')->update(['status' => 'cancelled', 'cancel_reason' => $reason, 'updated_at' => now()]);
            $plan->forceFill(['status' => 'cancelled', 'cancel_reason' => $reason, 'cancelled_at' => now()])->save();
            $this->audit->log('treatment_plan.cancelled', $plan, $reason, ['status' => $old], ['status' => 'cancelled']);

            return $plan;
        });
    }

    public function completeItem(TreatmentPlanItem $item, array $data, User $actor): TreatmentPlanItem
    {
        return DB::transaction(function () use ($item, $data, $actor) {
            $item = TreatmentPlanItem::lockForUpdate()->findOrFail($item->id);
            $plan = $item->plan;
            if (! in_array($plan->status, TreatmentPlan::OPEN, true)) {
                throw ValidationException::withMessages(['plan' => $plan->status === 'draft' ? 'اعتمد الخطة (موافقة المريض) قبل تنفيذ الإجراءات.' : 'الخطة مغلقة.']);
            }
            if ($item->status !== 'planned') {
                throw ValidationException::withMessages(['item' => 'هذا البند منفذ أو ملغى مسبقاً.']);
            }
            if (! empty($data['appointment_id']) && ! Appointment::where('id', $data['appointment_id'])->where('patient_id', $item->patient_id)->exists()) {
                throw ValidationException::withMessages(['appointment_id' => 'الموعد ليس لهذا المريض.']);
            }
            if (! empty($data['result_condition']) && ! $item->tooth) {
                throw ValidationException::withMessages(['result_condition' => 'البند غير مرتبط بسن.']);
            }

            $item->forceFill([
                'status' => 'completed',
                'completed_at' => now(),
                'completed_by' => $actor->id,
                'appointment_id' => $data['appointment_id'] ?? null,
                'notes' => ($data['notes'] ?? null) ?: $item->notes,
            ])->save();

            // The finding this procedure treated is resolved; the result is charted on the tooth.
            if ($item->chart_entry_id) {
                $finding = DentalChartEntry::find($item->chart_entry_id);
                if ($finding?->status === 'active') {
                    $this->resolveFinding($finding, $actor);
                }
            }
            if (! empty($data['result_condition'])) {
                $this->addFinding($plan->patient, [
                    'tooth' => $item->tooth,
                    'condition' => $data['result_condition'],
                    'surfaces' => $data['result_surfaces'] ?? $item->surfaces,
                    'notes' => $item->description,
                ], $actor);
            }

            $this->refreshStatus($plan);
            $this->audit->log('treatment_plan.item_completed', $plan, $item->description, [], ['item_id' => $item->id, 'tooth' => $item->tooth]);

            return $item;
        });
    }

    public function cancelItem(TreatmentPlanItem $item, string $reason): TreatmentPlanItem
    {
        if ($item->status !== 'planned') {
            throw ValidationException::withMessages(['item' => 'لا يمكن إلغاء بند منفذ أو ملغى.']);
        }
        $this->assertNotClosed($item->plan);
        $item->forceFill(['status' => 'cancelled', 'cancel_reason' => $reason])->save();
        $this->refreshStatus($item->plan);
        $this->audit->log('treatment_plan.item_cancelled', $item->plan, $reason, [], ['item_id' => $item->id]);

        return $item;
    }

    /** Completed procedures not on a valid invoice yet (a voided invoice releases them). */
    public function unbilledQuery(): Builder
    {
        return TreatmentPlanItem::query()->where('status', 'completed')->where(function (Builder $q) {
            $q->whereNull('invoice_item_id')
                ->orWhereHas('invoiceItem.invoice', fn (Builder $i) => $i->where('status', 'void'));
        });
    }

    /** @return array{total:string, completed:string, billed:string, planned_count:int, completed_count:int} */
    public function totals(TreatmentPlan $plan): array
    {
        $items = $plan->items()->with('invoiceItem.invoice:id,status')->get();
        $sum = fn ($rows) => $rows->sum(fn ($i) => BillingService::cents($i->price) - BillingService::cents($i->discount));
        $done = $items->where('status', 'completed');

        return [
            'total' => BillingService::money($sum($items->where('status', '!=', 'cancelled'))),
            'completed' => BillingService::money($sum($done)),
            'billed' => BillingService::money($sum($done->filter(fn ($i) => self::isBilled($i)))),
            'planned_count' => $items->where('status', 'planned')->count(),
            'completed_count' => $done->count(),
        ];
    }

    public static function isBilled(TreatmentPlanItem $item): bool
    {
        $invoice = $item->invoice_item_id ? $item->invoiceItem?->invoice : null;

        return $invoice !== null && $invoice->status !== 'void';
    }

    // ------------------------------------------------------------------

    protected function createItem(TreatmentPlan $plan, array $data, User $actor, string $prefix = ''): TreatmentPlanItem
    {
        [$fields, $price, $discount] = $this->resolveItem($plan, $data, $actor, $prefix);
        $item = new TreatmentPlanItem($fields);
        $item->forceFill([
            'treatment_plan_id' => $plan->id,
            'patient_id' => $plan->patient_id,
            'price' => $price,
            'discount' => $discount,
            'status' => 'planned',
        ])->save();

        return $item;
    }

    /** Validates one plan line and works out its price. @return array{0: array, 1: string, 2: string} */
    protected function resolveItem(TreatmentPlan $plan, array $data, User $actor, string $prefix = ''): array
    {
        $service = ! empty($data['service_id']) ? Service::find($data['service_id']) : null;
        if (! empty($data['service_id']) && ! $service) {
            throw ValidationException::withMessages([$prefix.'service_id' => 'الخدمة غير موجودة.']);
        }
        $description = ($data['description'] ?? null) ?: $service?->name;
        if (! $description) {
            throw ValidationException::withMessages([$prefix.'description' => 'اختر خدمة أو اكتب وصف الإجراء.']);
        }

        $tooth = ($data['tooth'] ?? null) ?: null;
        if ($tooth !== null && ! Teeth::isValid((string) $tooth)) {
            throw ValidationException::withMessages([$prefix.'tooth' => 'رقم السن غير صحيح (ترقيم FDI).']);
        }
        $surfaces = Teeth::normalizeSurfaces($data['surfaces'] ?? null);
        if ($surfaces === false) {
            throw ValidationException::withMessages([$prefix.'surfaces' => 'أسطح السن غير صحيحة.']);
        }

        $chartEntryId = ($data['chart_entry_id'] ?? null) ?: null;
        if ($chartEntryId) {
            $finding = DentalChartEntry::where('id', $chartEntryId)->where('patient_id', $plan->patient_id)->where('status', 'active')->first();
            if (! $finding) {
                throw ValidationException::withMessages([$prefix.'chart_entry_id' => 'التشخيص غير موجود أو ليس نشطاً لهذا المريض.']);
            }
            $tooth ??= $finding->tooth;
            $surfaces ??= $finding->surfaces;
        }

        // Same rule as invoices: only price managers can change a catalog price.
        $priceInput = $data['price'] ?? null;
        if ($service && ($priceInput === null || $priceInput === '' || ! $actor->hasPermission('services.manage'))) {
            $price = BillingService::cents($service->price);
        } elseif ($priceInput !== null && $priceInput !== '') {
            $price = BillingService::cents($priceInput);
        } else {
            throw ValidationException::withMessages([$prefix.'price' => 'السعر مطلوب للإجراء بدون خدمة.']);
        }
        $discount = BillingService::cents($data['discount'] ?? 0);
        if ($price < 0 || $discount < 0 || $discount > $price) {
            throw ValidationException::withMessages([$prefix.'discount' => 'الخصم أكبر من سعر الإجراء.']);
        }

        return [[
            'service_id' => $service?->id,
            'chart_entry_id' => $chartEntryId,
            'description' => $description,
            'tooth' => $tooth,
            'surfaces' => $surfaces,
            'phase' => max(1, (int) ($data['phase'] ?? 1)),
            'notes' => $data['notes'] ?? null,
        ], BillingService::money($price), BillingService::money($discount)];
    }

    protected function surfaces(string $condition, mixed $value, string $field): ?string
    {
        $surfaces = Teeth::normalizeSurfaces($value);
        if ($surfaces === false) {
            throw ValidationException::withMessages([$field => 'أسطح السن غير صحيحة.']);
        }

        return in_array($condition, Teeth::SURFACE_CONDITIONS, true) ? $surfaces : null;
    }

    protected function assertNotClosed(TreatmentPlan $plan): void
    {
        if (in_array($plan->status, ['completed', 'cancelled'], true)) {
            throw ValidationException::withMessages(['plan' => 'الخطة مغلقة.']);
        }
    }

    protected function refreshStatus(TreatmentPlan $plan): void
    {
        if (! in_array($plan->status, TreatmentPlan::OPEN, true)) {
            return;
        }
        $planned = $plan->items()->where('status', 'planned')->count();
        $completed = $plan->items()->where('status', 'completed')->count();

        if ($planned === 0 && $completed > 0) {
            $plan->forceFill(['status' => 'completed', 'completed_at' => now()])->save();
        } elseif ($completed > 0 && $plan->status === 'accepted') {
            $plan->forceFill(['status' => 'in_progress'])->save();
        }
    }
}
