<?php

namespace App\Http\Controllers\Platform;

use App\Http\Concerns\ListsResources;
use App\Http\Controllers\Controller;
use App\Models\Coupon;
use App\Models\Organization;
use App\Models\Subscription;
use App\Models\SubscriptionPayment;
use App\Services\AuditLogger;
use App\Services\SubscriptionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Subscriptions list, payment records (platform invoices) and discount coupons. */
class BillingController extends Controller
{
    use ListsResources;

    public function __construct(protected AuditLogger $audit) {}

    public function subscriptions(Request $request): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');

        $query = Subscription::with(['organization:id,name', 'plan:id,code,name_ar,name_en']);
        match ($request->query('state')) {
            'active' => $query->where('status', '!=', 'cancelled')->where('starts_at', '<=', now())->where('ends_at', '>', now()),
            'expired' => $query->where('ends_at', '<=', now()),
            'upcoming' => $query->where('starts_at', '>', now()),
            default => null,
        };

        return response()->json($this->paginateList($request, $query, [], ['status', 'plan_id', 'organization_id'], ['ends_at', 'starts_at', 'price'], '-ends_at'));
    }

    public function cancelSubscription(Subscription $subscription, SubscriptionService $service): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $service->cancel($subscription);

        return response()->json(['data' => $subscription->fresh()]);
    }

    public function payments(Request $request): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $query = SubscriptionPayment::with('organization:id,name');

        return response()->json($this->paginateList($request, $query, ['invoice_number', 'reference'], ['organization_id', 'method', 'status'], ['paid_at', 'amount'], '-paid_at'));
    }

    public function storePayment(Request $request, Organization $organization, SubscriptionService $service): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'currency' => ['nullable', 'string', 'size:3'],
            'method' => ['required', 'in:cash,bank_transfer,card,other'],
            'reference' => ['nullable', 'string', 'max:100'],
            'paid_at' => ['nullable', 'date', 'before_or_equal:now'],
            'subscription_id' => ['nullable', Rule::exists('subscriptions', 'id')->where('organization_id', $organization->id)],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        return response()->json(['data' => $service->recordPayment($organization, $data, $request->user()->id)], 201);
    }

    /** Refund marks the record; financial rows are never deleted. */
    public function refundPayment(SubscriptionPayment $payment): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        abort_if($payment->status === 'refunded', 422, 'تم استرجاع هذه الدفعة مسبقاً.');
        $payment->update(['status' => 'refunded']);
        $this->audit->log('subscription_payment.refunded', $payment, $payment->invoice_number, ['status' => 'paid'], ['status' => 'refunded'], $payment->organization_id);

        return response()->json(['data' => $payment]);
    }

    public function coupons(): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');

        return response()->json(['data' => Coupon::latest()->get()]);
    }

    public function storeCoupon(Request $request): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $coupon = Coupon::create($this->validateCoupon($request));
        $this->audit->log('coupon.created', $coupon, $coupon->code);

        return response()->json(['data' => $coupon], 201);
    }

    public function updateCoupon(Request $request, Coupon $coupon): JsonResponse
    {
        $this->authorize('platform.subscriptions.manage');
        $original = $coupon->getAttributes();
        $coupon->update($this->validateCoupon($request, $coupon));
        $this->audit->logChanges('coupon.updated', $coupon, $original);

        return response()->json(['data' => $coupon]);
    }

    protected function validateCoupon(Request $request, ?Coupon $coupon = null): array
    {
        $req = $coupon ? 'sometimes' : 'required';

        return $request->validate([
            'code' => [$req, 'alpha_dash', 'max:40', Rule::unique('coupons', 'code')->ignore($coupon?->id)],
            'type' => [$req, 'in:percent,fixed'],
            'value' => [$req, 'numeric', 'gt:0', Rule::when($request->input('type', $coupon?->type) === 'percent', ['max:100'])],
            'max_uses' => ['nullable', 'integer', 'min:1'],
            'valid_from' => ['nullable', 'date'],
            'valid_until' => ['nullable', 'date', 'after:valid_from'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
