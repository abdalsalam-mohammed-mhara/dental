<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Immutable stock ledger row. Corrections are new "adjustment" rows. */
class StockMovement extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    /** Types a user records by hand. "dispense" is created only by the pharmacy (PharmacyService). */
    public const TYPES = ['purchase', 'usage', 'adjustment', 'return', 'waste'];

    /** Created by billing only: a product sold on an invoice, and its return when the invoice is voided. */
    public const SALE_TYPES = ['sale', 'sale_return'];

    public const ALL_TYPES = [...self::TYPES, 'dispense', ...self::SALE_TYPES];

    protected $fillable = ['inventory_item_id', 'type', 'quantity', 'unit_cost', 'supplier_id', 'patient_id', 'expires_on', 'reference', 'notes', 'moved_at'];

    protected function casts(): array
    {
        return ['quantity' => 'decimal:2', 'unit_cost' => 'decimal:2', 'balance_after' => 'decimal:2', 'expires_on' => 'date', 'moved_at' => 'datetime'];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(InventoryItem::class, 'inventory_item_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function expense(): BelongsTo
    {
        return $this->belongsTo(Expense::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
