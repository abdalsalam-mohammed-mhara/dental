<?php

namespace App\Services;

use App\Models\Coupon;
use App\Models\Organization;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\SubscriptionPayment;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SubscriptionService
{
    public function __construct(protected AuditLogger $audit) {}

    /**
     * Put an organization on a plan. Enables the modules of (organization type ∩ plan).
     * A new subscription starts when the current one ends, unless starts_at is given.
     */
    public function subscribe(Organization $org, Plan $plan, array $options = []): Subscription
    {
        return DB::transaction(function () use ($org, $plan, $options) {
            $trial = (bool) ($options['trial'] ?? false);
            $current = $org->currentSubscription()->first();

            $startsAt = isset($options['starts_at'])
                ? CarbonImmutable::parse($options['starts_at'])
                : ($current && $current->ends_at->isFuture() ? CarbonImmutable::parse($current->ends_at) : CarbonImmutable::now());

            $endsAt = isset($options['ends_at'])
                ? CarbonImmutable::parse($options['ends_at'])
                : $startsAt->addDays($trial ? max($plan->trial_days, 1) : $plan->duration_days);

            if ($endsAt->lessThanOrEqualTo($startsAt)) {
                throw ValidationException::withMessages(['ends_at' => 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية.']);
            }

            $price = $trial ? 0.0 : (float) ($options['price'] ?? $plan->price);
            [$coupon, $discount] = $this->applyCoupon($options['coupon_code'] ?? null, $price);

            $subscription = Subscription::create([
                'organization_id' => $org->id,
                'plan_id' => $plan->id,
                'coupon_id' => $coupon?->id,
                'status' => $trial ? Subscription::STATUS_TRIAL : Subscription::STATUS_ACTIVE,
                'starts_at' => $startsAt,
                'ends_at' => $endsAt,
                'price' => $price,
                'discount' => $discount,
                'currency' => $plan->currency,
                'auto_renew' => (bool) ($options['auto_renew'] ?? false),
                'notes' => $options['notes'] ?? null,
            ]);

            $this->syncModules($org, $plan);

            $this->audit->log('subscription.created', $subscription, "اشتراك {$plan->name_ar} حتى {$endsAt->toDateString()}", [], $subscription->only(['plan_id', 'status', 'starts_at', 'ends_at', 'price', 'discount']), $org->id);

            return $subscription;
        });
    }

    /** Move the end date of the current subscription (extend or shorten). */
    public function changeEndDate(Organization $org, string $endsAt): Subscription
    {
        return DB::transaction(function () use ($org, $endsAt) {
            $sub = $org->currentSubscription()->lockForUpdate()->first();
            if (! $sub) {
                throw ValidationException::withMessages(['ends_at' => 'لا يوجد اشتراك لهذه المؤسسة. أنشئ اشتراكاً أولاً.']);
            }
            $new = CarbonImmutable::parse($endsAt);
            if ($new->lessThanOrEqualTo($sub->starts_at)) {
                throw ValidationException::withMessages(['ends_at' => 'تاريخ النهاية يجب أن يكون بعد بداية الاشتراك.']);
            }
            $old = $sub->ends_at->toDateTimeString();
            $sub->update(['ends_at' => $new]);
            $this->audit->log('subscription.end_date_changed', $sub, null, ['ends_at' => $old], ['ends_at' => $new->toDateTimeString()], $org->id);

            return $sub;
        });
    }

    public function cancel(Subscription $sub): void
    {
        $sub->forceFill(['status' => Subscription::STATUS_CANCELLED, 'cancelled_at' => now()])->save();
        $this->audit->log('subscription.cancelled', $sub, null, [], [], $sub->organization_id);
    }

    public function recordPayment(Organization $org, array $data, ?int $recordedBy): SubscriptionPayment
    {
        return DB::transaction(function () use ($org, $data, $recordedBy) {
            $payment = SubscriptionPayment::create([
                'invoice_number' => $this->nextInvoiceNumber(),
                'organization_id' => $org->id,
                'subscription_id' => $data['subscription_id'] ?? $org->currentSubscription()->value('id'),
                'amount' => $data['amount'],
                'currency' => $data['currency'] ?? $org->currency,
                'method' => $data['method'] ?? 'cash',
                'reference' => $data['reference'] ?? null,
                'status' => 'paid',
                'paid_at' => $data['paid_at'] ?? now(),
                'recorded_by' => $recordedBy,
                'notes' => $data['notes'] ?? null,
            ]);

            $this->audit->log('subscription_payment.recorded', $payment, "{$payment->amount} {$payment->currency}", [], $payment->only(['invoice_number', 'amount', 'method', 'paid_at']), $org->id);

            return $payment;
        });
    }

    /** Enabled modules = organization type defaults ∩ plan modules. */
    public function syncModules(Organization $org, Plan $plan): void
    {
        $typeModules = $org->type->modules()->pluck('modules.id');
        $planModules = $plan->modules()->pluck('modules.id');
        $ids = $typeModules->intersect($planModules)->values();

        $org->modules()->sync($ids->mapWithKeys(fn ($id) => [$id => ['is_enabled' => true]])->all());
        $org->flushModuleCache();
    }

    /** @return array{0: ?Coupon, 1: float} */
    protected function applyCoupon(?string $code, float $price): array
    {
        if (! $code) {
            return [null, 0.0];
        }
        $coupon = Coupon::where('code', $code)->lockForUpdate()->first();
        if (! $coupon || ! $coupon->isUsable()) {
            throw ValidationException::withMessages(['coupon_code' => 'كود الخصم غير صالح أو منتهي.']);
        }
        $coupon->increment('used_count');

        return [$coupon, $coupon->discountFor($price)];
    }

    protected function nextInvoiceNumber(): string
    {
        $prefix = 'PLT-'.now()->format('Y').'-';
        $last = SubscriptionPayment::where('invoice_number', 'like', $prefix.'%')->lockForUpdate()->max('invoice_number');
        $seq = $last ? ((int) substr($last, strlen($prefix))) + 1 : 1;

        return $prefix.str_pad((string) $seq, 6, '0', STR_PAD_LEFT);
    }
}
