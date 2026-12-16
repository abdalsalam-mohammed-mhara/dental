<?php

namespace App\Models;

use App\Models\Concerns\BelongsToBranch;
use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Invoice extends Model
{
    use BelongsToBranch, BelongsToOrganization;

    public const STATUS_UNPAID = 'unpaid';

    public const STATUS_PARTIAL = 'partial';

    public const STATUS_PAID = 'paid';

    public const STATUS_VOID = 'void';

    // Amounts and status are computed by BillingService only.
    protected $fillable = ['branch_id', 'patient_id', 'appointment_id', 'doctor_id', 'issued_at', 'due_date', 'notes'];

    protected function casts(): array
    {
        return [
            'issued_at' => 'datetime',
            'due_date' => 'date',
            'voided_at' => 'datetime',
            'subtotal' => 'decimal:2',
            'discount' => 'decimal:2',
            'tax' => 'decimal:2',
            'tax_rate' => 'decimal:2',
            'tax_services' => 'decimal:2',
            'total' => 'decimal:2',
            'paid_amount' => 'decimal:2',
            'commission_rate' => 'decimal:2',
        ];
    }

    /**
     * balance = all that is still unpaid on the invoice; insurance_due = the part an active
     * insurance claim still covers (the insurer pays it); patient_balance = what the patient owes.
     */
    protected $appends = ['balance', 'insurance_due', 'patient_balance'];

    public function getBalanceAttribute(): string
    {
        return self::fmt($this->balanceCents());
    }

    public function getInsuranceDueAttribute(): string
    {
        return self::fmt($this->insuranceDueCents());
    }

    public function getPatientBalanceAttribute(): string
    {
        return self::fmt($this->balanceCents() - $this->insuranceDueCents());
    }

    public function balanceCents(): int
    {
        if ($this->status === self::STATUS_VOID) {
            return 0;
        }

        return (int) round($this->total * 100) - (int) round($this->paid_amount * 100);
    }

    /**
     * Still expected from the insurer: the active claim's amount (approved amount once answered)
     * minus the insurer's valid receipts, never more than the invoice balance. A rejected or
     * cancelled claim expects nothing, so that part goes back to the patient.
     */
    public function insuranceDueCents(): int
    {
        if ($this->status === self::STATUS_VOID || ! $this->getKey()) {
            return 0;
        }
        $claim = $this->activeClaim;
        if (! $claim) {
            return 0;
        }
        $expected = (int) round(($claim->status === 'approved' ? $claim->approved_amount : $claim->claimed_amount) * 100);
        $paid = (int) round((array_key_exists('insurer_paid', $claim->getAttributes()) ? (float) $claim->insurer_paid : (float) $claim->payments()->where('status', 'valid')->sum('amount')) * 100);

        return max(0, min($expected - $paid, $this->balanceCents()));
    }

    protected static function fmt(int $cents): string
    {
        return number_format($cents / 100, 2, '.', '');
    }

    /** The claim that still holds the invoice (draft, submitted or approved); one at a time. */
    public function activeClaim(): HasOne
    {
        return $this->hasOne(InsuranceClaim::class)->whereIn('status', InsuranceClaim::ACTIVE)
            ->withSum(['payments as insurer_paid' => fn ($q) => $q->where('status', 'valid')], 'amount');
    }

    public function items(): HasMany
    {
        return $this->hasMany(InvoiceItem::class);
    }

    public function allocations(): HasMany
    {
        return $this->hasMany(PaymentAllocation::class);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'doctor_id');
    }

    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }

    public function doctorTransfers(): HasMany
    {
        return $this->hasMany(InvoiceDoctorTransfer::class)->latest('id');
    }
}
