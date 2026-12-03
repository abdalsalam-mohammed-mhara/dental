<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A cash box or bank account. Its balance is computed (see FinanceService::balances). */
class CashAccount extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    /** branch_id NULL = shared by every branch of the organization. */
    protected bool $sharedWithoutBranch = true;

    public const TYPES = ['cash', 'bank'];

    protected $fillable = ['branch_id', 'name', 'type', 'bank_name', 'account_number', 'opening_balance', 'is_active', 'notes'];

    protected function casts(): array
    {
        return ['opening_balance' => 'decimal:2', 'is_active' => 'boolean'];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
