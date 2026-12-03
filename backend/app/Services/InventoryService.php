<?php

namespace App\Services;

use App\Models\InventoryItem;
use App\Models\StockMovement;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Stock movements. Quantities are handled in hundredths and money in cents (integers).
 *
 * - purchase: stock in at a unit cost; the item's average cost is re-weighted.
 *   Optionally records the matching expense (same transaction).
 * - usage / waste / return (to supplier): stock out, never below zero.
 * - adjustment: a physical count; the difference to the system quantity is recorded.
 * Movements are never edited or deleted: a mistake is corrected by another movement.
 */
class InventoryService
{
    public const OUT = ['usage', 'waste', 'return', 'dispense', 'sale'];

    public function __construct(protected AuditLogger $audit, protected FinanceService $finance) {}

    public function move(InventoryItem $item, array $data, User $actor): StockMovement
    {
        return DB::transaction(function () use ($item, $data, $actor) {
            $item = InventoryItem::lockForUpdate()->findOrFail($item->id);
            $current = self::hundredths($item->quantity);
            $type = $data['type'];
            $unitCost = null;

            if ($type === 'adjustment') {
                $delta = self::hundredths($data['counted_quantity']) - $current;
                if ($delta === 0) {
                    throw ValidationException::withMessages(['counted_quantity' => 'الكمية المعدودة تساوي الكمية الحالية؛ لا يوجد فرق لتسجيله.']);
                }
            } else {
                $qty = self::hundredths($data['quantity']);
                if ($qty <= 0) {
                    throw ValidationException::withMessages(['quantity' => 'الكمية يجب أن تكون أكبر من صفر.']);
                }
                $delta = in_array($type, self::OUT, true) ? -$qty : $qty;
            }

            if ($current + $delta < 0) {
                throw ValidationException::withMessages(['quantity' => 'الكمية المتوفرة ('.self::fmt($current).') لا تكفي.']);
            }

            $avg = BillingService::cents($item->average_cost);
            if ($type === 'purchase') {
                $unitCost = BillingService::cents($data['unit_cost'] ?? 0);
                // Weighted average of the stock on hand and the new batch.
                $avg = $current > 0 ? intdiv($current * $avg + $delta * $unitCost + intdiv($current + $delta, 2), $current + $delta) : $unitCost;
            }

            $expenseId = null;
            if ($type === 'purchase' && ! empty($data['record_expense'])) {
                if (! $actor->hasPermission('expenses.manage')) {
                    throw ValidationException::withMessages(['record_expense' => 'ليست لديك صلاحية تسجيل المصروفات.']);
                }
                $total = intdiv($delta * $unitCost + 50, 100);
                if ($total > 0) {
                    $expenseId = $this->finance->createExpense([
                        'spent_on' => $data['moved_on'] ?? now()->toDateString(),
                        'category' => $data['expense_category'] ?? 'مشتريات مخزون',
                        'description' => $item->name.' × '.self::fmt($delta),
                        'amount' => BillingService::money($total),
                        'method' => $data['expense_method'] ?? 'cash',
                        'cash_account_id' => $data['cash_account_id'] ?? null,
                        'supplier_id' => $data['supplier_id'] ?? null,
                        'reference' => $data['reference'] ?? null,
                    ], $actor)->id;
                }
            }

            $movement = new StockMovement([
                'inventory_item_id' => $item->id,
                'type' => $type,
                'quantity' => self::fmt($delta),
                'unit_cost' => $unitCost !== null ? BillingService::money($unitCost) : null,
                'supplier_id' => $data['supplier_id'] ?? null,
                'patient_id' => $data['patient_id'] ?? null,
                'expires_on' => $data['expires_on'] ?? null,
                'reference' => $data['reference'] ?? null,
                'notes' => $data['notes'] ?? null,
                'moved_at' => now(),
            ]);
            $movement->forceFill([
                'branch_id' => $item->branch_id, // the item's branch, never the request input
                'balance_after' => self::fmt($current + $delta),
                'expense_id' => $expenseId,
                'prescription_id' => $data['prescription_id'] ?? null, // internal callers only (PharmacyService)
                'invoice_id' => $data['invoice_id'] ?? null, // internal callers only (BillingService)
                'created_by' => $actor->id,
            ])->save();

            $itemUpdate = ['quantity' => self::fmt($current + $delta), 'average_cost' => BillingService::money($avg)];
            if ($type === 'purchase') {
                $itemUpdate['purchase_price'] = BillingService::money($unitCost);
                // Nearest expiry: a new batch replaces it when the old stock was gone, otherwise the earlier date wins.
                if (! empty($data['expires_on'])) {
                    $new = substr((string) $data['expires_on'], 0, 10);
                    $old = $item->expires_on?->toDateString();
                    $itemUpdate['expires_on'] = ($current <= 0 || ! $old || $new < $old) ? $new : $old;
                }
            }
            $item->forceFill($itemUpdate)->save();
            $this->audit->log("stock.{$type}", $item, $item->name, ['quantity' => self::fmt($current)], ['quantity' => self::fmt($current + $delta), 'movement_id' => $movement->id]);

            return $movement;
        });
    }

    public static function hundredths(mixed $v): int
    {
        return (int) round(((float) $v) * 100);
    }

    public static function fmt(int $hundredths): string
    {
        return number_format($hundredths / 100, 2, '.', '');
    }
}
