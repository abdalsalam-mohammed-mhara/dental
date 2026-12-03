<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Manual deposit, withdrawal or one side of a transfer. Voided, never deleted. */
class CashMovement extends Model
{
    use BelongsToOrganization;

    public const TYPES = ['deposit', 'withdrawal', 'transfer_in', 'transfer_out'];

    protected $fillable = ['cash_account_id', 'type', 'amount', 'moved_on', 'description', 'reference'];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'moved_on' => 'date', 'voided_at' => 'datetime'];
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(CashAccount::class, 'cash_account_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
