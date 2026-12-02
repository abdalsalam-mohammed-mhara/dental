<?php

namespace App\Http\Resources;

use App\Models\Organization;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Organization */
class OrganizationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $sub = $this->relationLoaded('currentSubscription') ? $this->currentSubscription : null;

        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'name' => $this->name,
            'slug' => $this->slug,
            'email' => $this->email,
            'phone' => $this->phone,
            'country' => $this->country,
            'city' => $this->city,
            'address' => $this->address,
            'locale' => $this->locale,
            'timezone' => $this->timezone,
            'currency' => $this->currency,
            'status' => $this->status,
            'suspension_reason' => $this->suspension_reason,
            'suspended_at' => $this->suspended_at?->toIso8601String(),
            'type' => $this->whenLoaded('type', fn () => [
                'id' => $this->type->id, 'code' => $this->type->code, 'name_ar' => $this->type->name_ar, 'name_en' => $this->type->name_en,
            ]),
            'subscription' => $this->when($this->relationLoaded('currentSubscription'), fn () => $sub ? [
                'id' => $sub->id,
                'status' => $sub->status,
                'plan' => $sub->plan ? ['id' => $sub->plan->id, 'code' => $sub->plan->code, 'name_ar' => $sub->plan->name_ar, 'name_en' => $sub->plan->name_en] : null,
                'starts_at' => $sub->starts_at->toIso8601String(),
                'ends_at' => $sub->ends_at->toIso8601String(),
                'is_expired' => $sub->isExpired(),
                'days_left' => (int) max(0, now()->diffInDays($sub->ends_at, false)),
            ] : null),
            'modules' => $this->whenLoaded('modules', fn () => $this->modules->where('pivot.is_enabled', true)->pluck('code')->values()),
            'users_count' => $this->whenCounted('users'),
            'branches_count' => $this->whenCounted('branches'),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
