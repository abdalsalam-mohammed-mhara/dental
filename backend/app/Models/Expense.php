<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** An expense. Voided with a reason, never deleted. Number and status are set by FinanceService. */
class Expense extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const METHODS = ['cash', 'card', 'bank_transfer', 'cheque', 'other'];

    protected $fillable = ['branch_id', 'spent_on', 'category', 'description', 'amount', 'method', 'cash_account_id', 'supplier_id', 'reference', 'notes'];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'spent_on' => 'date', 'voided_at' => 'datetime'];
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(CashAccount::class, 'cash_account_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
