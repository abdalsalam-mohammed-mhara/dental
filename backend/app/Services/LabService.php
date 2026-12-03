<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\LabOrder;
use App\Models\LabOrderItem;
use App\Models\LabTest;
use App\Models\Patient;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Lab order workflow: ordered → collected → completed (released), or cancelled while open.
 *
 * - Results are entered while the order is open and released together ("complete").
 * - A released result is corrected only with a reason; the previous value stays in the item's history.
 * - Billing creates one invoice for the order's tests; it cannot be billed twice unless that invoice is voided.
 */
class LabService
{
    public function __construct(protected DocumentNumbers $numbers, protected AuditLogger $audit, protected BillingService $billing) {}

    public function create(Patient $patient, array $data, User $actor): LabOrder
    {
        return DB::transaction(function () use ($patient, $data, $actor) {
            $tests = LabTest::where('is_active', true)->whereIn('id', $data['test_ids'])->get()->keyBy('id');
            if ($tests->count() !== count(array_unique($data['test_ids']))) {
                throw ValidationException::withMessages(['test_ids' => 'أحد التحاليل غير موجود أو موقوف.']);
            }

            $order = new LabOrder([
                'branch_id' => $data['branch_id'] ?? $actor->branch_id,
                'patient_id' => $patient->id,
                'doctor_id' => $data['doctor_id'] ?? null,
                'priority' => $data['priority'] ?? 'routine',
                'clinical_notes' => $data['clinical_notes'] ?? null,
            ]);
            $order->forceFill([
                'number' => $this->numbers->next('lab_order', 'LAB'),
                'status' => 'ordered',
                'ordered_at' => now(),
                'created_by' => $actor->id,
            ])->save();

            foreach (array_unique($data['test_ids']) as $id) {
                $test = $tests[$id];
                $order->items()->create([
                    'lab_test_id' => $test->id,
                    'name' => $test->name,
                    'unit' => $test->unit,
                    'reference_range' => $test->reference_range,
                    'price' => $test->price,
                ]);
            }
            $this->audit->log('lab_order.created', $order, $order->number, [], ['patient_id' => $patient->id, 'tests' => $tests->pluck('name')->values()->all()]);

            return $order;
        });
    }

    public function collect(LabOrder $order, User $actor): LabOrder
    {
        return $this->locked($order, function (LabOrder $order) {
            $this->expectStatus($order, ['ordered'], 'العينة مسجلة مسبقاً أو الطلب مغلق.');
            $order->forceFill(['status' => 'collected', 'collected_at' => now()])->save();
            $this->audit->log('lab_order.collected', $order, $order->number);

            return $order;
        });
    }

    /** @param list<array{id:int, value:?string, flag:?string, notes:?string}> $results */
    public function saveResults(LabOrder $order, array $results, User $actor): LabOrder
    {
        return $this->locked($order, function (LabOrder $order) use ($results, $actor) {
            $this->expectStatus($order, ['ordered', 'collected'], 'لا تُعدَّل نتائج طلب مغلق. استخدم تصحيح النتيجة.');
            $items = $order->items()->get()->keyBy('id');
            foreach ($results as $i => $r) {
                $item = $items[$r['id']] ?? throw ValidationException::withMessages(["results.$i.id" => 'البند ليس من هذا الطلب.']);
                $value = $this->clean($r['value'] ?? null);
                $item->forceFill([
                    'result_value' => $value,
                    'result_flag' => $value === null ? null : ($r['flag'] ?? null),
                    'result_notes' => $this->clean($r['notes'] ?? null),
                    'resulted_at' => $value === null ? null : ($item->result_value === $value && $item->resulted_at ? $item->resulted_at : now()),
                    'resulted_by' => $value === null ? null : ($item->result_value === $value && $item->resulted_by ? $item->resulted_by : $actor->id),
                ])->save();
            }
            if ($order->status === 'ordered' && $items->contains(fn ($i) => $i->fresh()->result_value !== null)) {
                $order->forceFill(['status' => 'collected', 'collected_at' => $order->collected_at ?? now()])->save();
            }

            return $order;
        });
    }

    public function complete(LabOrder $order, User $actor): LabOrder
    {
        return $this->locked($order, function (LabOrder $order) use ($actor) {
            $this->expectStatus($order, ['ordered', 'collected'], 'الطلب مغلق.');
            $missing = $order->items()->whereNull('result_value')->pluck('name');
            if ($missing->isNotEmpty()) {
                throw ValidationException::withMessages(['results' => 'أدخل نتائج كل التحاليل قبل الاعتماد: '.$missing->join('، ')]);
            }
            $order->forceFill(['status' => 'completed', 'completed_at' => now(), 'completed_by' => $actor->id, 'collected_at' => $order->collected_at ?? now()])->save();
            $this->audit->log('lab_order.completed', $order, $order->number);

            return $order;
        });
    }

    public function amend(LabOrder $order, LabOrderItem $item, array $data, User $actor): LabOrderItem
    {
        return $this->locked($order, function (LabOrder $order) use ($item, $data, $actor) {
            $this->expectStatus($order, ['completed'], 'التصحيح للنتائج المعتمدة فقط؛ عدّل الطلب المفتوح مباشرة.');
            abort_unless($item->lab_order_id === $order->id, 404);
            $item = LabOrderItem::lockForUpdate()->findOrFail($item->id);
            $old = $item->only(['result_value', 'result_flag', 'result_notes', 'resulted_at', 'resulted_by']);

            $history = $item->history ?? [];
            $history[] = [...$old, 'resulted_at' => $item->resulted_at?->toIso8601String(), 'replaced_at' => now()->toIso8601String(), 'replaced_by' => $actor->id, 'reason' => $data['reason']];
            $item->forceFill([
                'result_value' => $this->clean($data['value']),
                'result_flag' => $data['flag'] ?? null,
                'result_notes' => $this->clean($data['notes'] ?? null),
                'resulted_at' => now(),
                'resulted_by' => $actor->id,
                'history' => $history,
            ])->save();
            $this->audit->log('lab_result.amended', $order, $data['reason'], $old, $item->only(['result_value', 'result_flag', 'result_notes']));

            return $item;
        });
    }

    public function cancel(LabOrder $order, string $reason, User $actor): LabOrder
    {
        return $this->locked($order, function (LabOrder $order) use ($reason) {
            $this->expectStatus($order, ['ordered', 'collected'], 'لا يُلغى طلب معتمد أو ملغى.');
            if ($order->invoice_id && Invoice::whereKey($order->invoice_id)->where('status', '!=', Invoice::STATUS_VOID)->exists()) {
                throw ValidationException::withMessages(['order' => 'الطلب مفوتر. ألغِ الفاتورة أولاً.']);
            }
            $order->forceFill(['status' => 'cancelled', 'cancelled_at' => now(), 'cancel_reason' => $reason])->save();
            $this->audit->log('lab_order.cancelled', $order, $reason);

            return $order;
        });
    }

    public function bill(LabOrder $order, User $actor): Invoice
    {
        return DB::transaction(function () use ($order, $actor) {
            $order = LabOrder::lockForUpdate()->findOrFail($order->id);
            $this->expectStatus($order, ['ordered', 'collected', 'completed'], 'لا يُفوتر طلب ملغى.');
            if ($order->invoice_id && Invoice::whereKey($order->invoice_id)->where('status', '!=', Invoice::STATUS_VOID)->exists()) {
                throw ValidationException::withMessages(['order' => 'الطلب مفوتر مسبقاً.']);
            }
            $items = $order->items()->get();
            $invoice = $this->billing->createInvoice([
                'patient_id' => $order->patient_id,
                'doctor_id' => $order->doctor_id,
                'branch_id' => $order->branch_id,
                'notes' => 'طلب مختبر '.$order->number,
                // Lab work carries no doctor share unless the organization bills it as a service.
                'items' => $items->map(fn ($i) => ['description' => 'تحليل: '.$i->name, 'unit_price' => $i->price, 'fixed_commission_rate' => '0.00'])->all(),
            ], $actor);
            $order->forceFill(['invoice_id' => $invoice->id])->save();
            $this->audit->log('lab_order.billed', $order, $invoice->number);

            return $invoice;
        });
    }

    // ------------------------------------------------------------------

    protected function locked(LabOrder $order, callable $fn)
    {
        return DB::transaction(fn () => $fn(LabOrder::lockForUpdate()->findOrFail($order->id)));
    }

    protected function expectStatus(LabOrder $order, array $statuses, string $message): void
    {
        if (! in_array($order->status, $statuses, true)) {
            throw ValidationException::withMessages(['status' => $message]);
        }
    }

    protected function clean(?string $v): ?string
    {
        $v = $v === null ? null : trim($v);

        return $v === '' ? null : $v;
    }
}
