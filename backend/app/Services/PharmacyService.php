<?php

namespace App\Services;

use App\Models\InventoryItem;
use App\Models\Invoice;
use App\Models\Patient;
use App\Models\Prescription;
use App\Models\PrescriptionItem;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Prescriptions and dispensing.
 *
 * - A prescription line may point to a stocked medicine (inventory item flagged as medication) or
 *   only name a drug the patient buys elsewhere. Only stocked lines are dispensed.
 * - Dispensing moves stock out through InventoryService (type "dispense", never below zero) and can
 *   bill the dispensed quantities at the medicine's selling price, in the same transaction.
 * - Status: active → partial → dispensed; a prescription with nothing dispensed may be cancelled.
 */
class PharmacyService
{
    public function __construct(
        protected DocumentNumbers $numbers,
        protected AuditLogger $audit,
        protected InventoryService $inventory,
        protected BillingService $billing,
    ) {}

    public function create(Patient $patient, array $data, User $actor): Prescription
    {
        return DB::transaction(function () use ($patient, $data, $actor) {
            $ids = collect($data['items'])->pluck('inventory_item_id')->filter()->unique();
            $stock = InventoryItem::whereIn('id', $ids)->where('is_medication', true)->where('is_active', true)->get()->keyBy('id');
            if ($stock->count() !== $ids->count()) {
                throw ValidationException::withMessages(['items' => 'أحد الأدوية غير موجود في الصيدلية أو موقوف.']);
            }

            $rx = new Prescription([
                'branch_id' => $data['branch_id'] ?? $actor->branch_id,
                'patient_id' => $patient->id,
                'doctor_id' => $data['doctor_id'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
            $rx->forceFill(['number' => $this->numbers->next('prescription', 'RX'), 'status' => 'active', 'prescribed_at' => now()])->save();

            foreach ($data['items'] as $i => $line) {
                $item = isset($line['inventory_item_id']) ? $stock[$line['inventory_item_id']] : null;
                $name = trim((string) ($line['drug_name'] ?? '')) ?: $item?->name;
                if (! $name) {
                    throw ValidationException::withMessages(["items.$i.drug_name" => 'اكتب اسم الدواء.']);
                }
                $rx->items()->create([...$line, 'drug_name' => $name, 'quantity' => $line['quantity'] ?? 1]);
            }
            $this->audit->log('prescription.created', $rx, $rx->number, [], ['patient_id' => $patient->id, 'items' => $rx->items()->pluck('drug_name')->all()]);

            return $rx;
        });
    }

    /**
     * @param  list<array{id:int, quantity:numeric}>  $lines
     * @return array{prescription: Prescription, invoice: ?Invoice}
     */
    public function dispense(Prescription $rx, array $lines, bool $bill, User $actor): array
    {
        return DB::transaction(function () use ($rx, $lines, $bill, $actor) {
            $rx = Prescription::lockForUpdate()->findOrFail($rx->id);
            if (! in_array($rx->status, ['active', 'partial'], true)) {
                throw ValidationException::withMessages(['status' => 'الوصفة مصروفة بالكامل أو ملغاة.']);
            }
            $items = $rx->items()->with('stockItem')->lockForUpdate()->get()->keyBy('id');
            $billLines = [];
            $any = false;

            foreach ($lines as $i => $line) {
                $qty = InventoryService::hundredths($line['quantity']);
                if ($qty === 0) {
                    continue;
                }
                $item = $items[$line['id']] ?? throw ValidationException::withMessages(["lines.$i.id" => 'البند ليس من هذه الوصفة.']);
                if (! $item->stockItem) {
                    throw ValidationException::withMessages(["lines.$i.id" => "«{$item->drug_name}» غير متوفر في الصيدلية."]);
                }
                $left = InventoryService::hundredths($item->quantity) - InventoryService::hundredths($item->dispensed_quantity);
                if ($qty < 0 || $qty > $left) {
                    throw ValidationException::withMessages(["lines.$i.quantity" => "الكمية المتبقية من «{$item->drug_name}» هي ".InventoryService::fmt($left).'.']);
                }

                $this->inventory->move($item->stockItem, [
                    'type' => 'dispense',
                    'quantity' => InventoryService::fmt($qty),
                    'patient_id' => $rx->patient_id,
                    'reference' => $rx->number,
                    'prescription_id' => $rx->id,
                ], $actor);
                $item->forceFill(['dispensed_quantity' => InventoryService::fmt(InventoryService::hundredths($item->dispensed_quantity) + $qty)])->save();
                $any = true;

                $price = BillingService::cents($item->stockItem->sell_price ?? 0);
                if ($bill && $price > 0) {
                    $billLines[] = ['description' => 'دواء: '.$item->drug_name, 'quantity' => InventoryService::fmt($qty), 'unit_price' => BillingService::money($price), 'fixed_commission_rate' => '0.00'];
                }
            }
            if (! $any) {
                throw ValidationException::withMessages(['lines' => 'حدد كمية لصرفها.']);
            }

            $open = $items->filter(fn (PrescriptionItem $i) => $i->inventory_item_id
                && InventoryService::hundredths($i->dispensed_quantity) < InventoryService::hundredths($i->quantity));
            $rx->forceFill(['status' => $open->isEmpty() ? 'dispensed' : 'partial'])->save();

            $invoice = null;
            if ($billLines) {
                $invoice = $this->billing->createInvoice([
                    'patient_id' => $rx->patient_id,
                    'doctor_id' => $rx->doctor_id,
                    'branch_id' => $rx->branch_id,
                    'notes' => 'صرف الوصفة '.$rx->number,
                    'items' => $billLines,
                ], $actor);
            }
            $this->audit->log('prescription.dispensed', $rx, $rx->number, [], ['status' => $rx->status, 'invoice' => $invoice?->number]);

            return ['prescription' => $rx, 'invoice' => $invoice];
        });
    }

    public function cancel(Prescription $rx, string $reason): Prescription
    {
        return DB::transaction(function () use ($rx, $reason) {
            $rx = Prescription::lockForUpdate()->findOrFail($rx->id);
            if ($rx->status !== 'active') {
                throw ValidationException::withMessages(['status' => 'لا تُلغى وصفة صُرف منها شيء أو ملغاة.']);
            }
            $rx->forceFill(['status' => 'cancelled', 'cancelled_at' => now(), 'cancel_reason' => $reason])->save();
            $this->audit->log('prescription.cancelled', $rx, $reason);

            return $rx;
        });
    }
}
