<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\InventoryItem;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use App\Models\VisitOrder;
use App\Support\Tenancy\BranchContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Doctor work orders: what was done in a visit (services on teeth, materials given, notes), sent
 * to the reception desk. The desk imports one into the checkout, which bills it (status billed,
 * linked to the invoice). Life cycle: sent → billed, or sent → cancelled (with a reason).
 *
 * Prices on the order are a snapshot for the doctor to see; the desk bills at the current price
 * list. A service done on several teeth is one line with its teeth; the desk bills one line per tooth.
 */
class VisitOrderService
{
    public function __construct(protected AuditLogger $audit, protected Notifier $notifier) {}

    public function create(Patient $patient, User $doctor, array $data, User $actor): VisitOrder
    {
        return DB::transaction(function () use ($patient, $doctor, $data, $actor) {
            $appointment = null;
            if (! empty($data['appointment_id'])) {
                $appointment = Appointment::find($data['appointment_id']);
                if (! $appointment || $appointment->patient_id !== $patient->id || $appointment->doctor_id !== $doctor->id) {
                    throw ValidationException::withMessages(['appointment_id' => 'الموعد ليس لهذا المريض مع هذا الطبيب.']);
                }
                if (VisitOrder::where('appointment_id', $appointment->id)->where('status', '!=', 'cancelled')->exists()) {
                    throw ValidationException::withMessages(['appointment_id' => 'أُرسل طلب لهذه الجلسة مسبقاً.']);
                }
            }

            $order = new VisitOrder([
                'branch_id' => $appointment?->branch_id,
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'appointment_id' => $appointment?->id,
                'work_done' => $data['work_done'] ?? null,
                'given' => $data['given'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $order->forceFill(['status' => 'sent', 'created_by' => $actor->id])->save();

            foreach ($data['items'] ?? [] as $i => $item) {
                if (! empty($item['service_id'])) {
                    $service = Service::where('is_active', true)->find($item['service_id']);
                    if (! $service) {
                        throw ValidationException::withMessages(["items.{$i}.service_id" => 'الخدمة غير متاحة.']);
                    }
                    $teeth = array_values(array_unique($item['teeth'] ?? []));
                    $order->items()->create([
                        'kind' => 'service', 'service_id' => $service->id, 'description' => $service->name,
                        'teeth' => $teeth ?: null, 'quantity' => $teeth ? count($teeth) : ($item['quantity'] ?? 1), 'unit_price' => $service->price,
                    ]);
                } else {
                    $product = InventoryItem::where('is_product', true)->where('is_active', true)->find($item['inventory_item_id'] ?? 0);
                    if (! $product) {
                        throw ValidationException::withMessages(["items.{$i}.inventory_item_id" => 'المادة غير متاحة.']);
                    }
                    $order->items()->create([
                        'kind' => 'product', 'inventory_item_id' => $product->id, 'description' => $product->name,
                        'quantity' => $item['quantity'] ?? 1, 'unit_price' => $product->sell_price ?? 0,
                    ]);
                }
            }
            if (! $order->items()->exists() && ! $order->work_done && ! $order->given) {
                throw ValidationException::withMessages(['items' => 'أضف خدمة أو مادة، أو اكتب ما تم عمله.']);
            }

            $this->audit->log('visit_order.sent', $order, $patient->file_number, [], ['items' => $order->items()->count()]);
            $name = trim($patient->first_name.' '.$patient->last_name);
            $this->notifier->toDesk(
                $order->branch_id ?? app(BranchContext::class)->current(),
                'visit_order.sent',
                "طلب فوترة من {$doctor->name}",
                "المريض {$name} — ".$order->items()->pluck('description')->implode('، '),
                '/app/reception?order='.$order->id,
                ['visit_order_id' => $order->id, 'patient_id' => $patient->id],
                $actor,
            );

            return $this->load($order);
        });
    }

    public function cancel(VisitOrder $order, string $reason, User $actor): VisitOrder
    {
        if ($order->status !== 'sent') {
            throw ValidationException::withMessages(['status' => 'لا يُلغى إلا طلب لم يُفوتر بعد.']);
        }
        $order->forceFill(['status' => 'cancelled', 'cancelled_at' => now(), 'cancel_reason' => $reason])->save();
        $this->audit->log('visit_order.cancelled', $order, $reason);

        return $this->load($order);
    }

    /** Called inside the desk checkout transaction. */
    public function markBilled(int $orderId, int $patientId, int $invoiceId): void
    {
        $order = VisitOrder::lockForUpdate()->find($orderId);
        if (! $order || $order->patient_id !== $patientId) {
            throw ValidationException::withMessages(['visit_order_id' => 'طلب الطبيب ليس لهذا المريض.']);
        }
        if ($order->status !== 'sent') {
            throw ValidationException::withMessages(['visit_order_id' => 'طلب الطبيب فُوتر أو أُلغي مسبقاً.']);
        }
        $order->forceFill(['status' => 'billed', 'billed_at' => now(), 'invoice_id' => $invoiceId])->save();
    }

    public function load(VisitOrder $order): VisitOrder
    {
        return $order->load(['items', 'doctor:id,name', 'patient:id,file_number,first_name,last_name,phone,gender,date_of_birth', 'invoice:id,number,status']);
    }
}
