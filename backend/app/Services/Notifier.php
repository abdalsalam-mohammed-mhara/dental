<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\StaffNotification;
use App\Models\User;
use App\Models\WaitlistEntry;
use App\Support\Tenancy\BranchScope;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Collection;

/**
 * In-app notifications for staff (the bell in the header). Never sent outside the app.
 *
 * - toUser(): one person (a doctor about his booking, a transferred invoice…).
 * - toDesk(): everyone at the reception desk of a branch: active staff of the organization who can
 *   bill (invoices.create) and work in that branch. The actor is never notified of his own action.
 */
class Notifier
{
    public function __construct(protected TenantContext $tenant) {}

    public function toUser(?User $user, string $type, string $title, ?string $body = null, ?string $link = null, array $data = [], ?int $branchId = null, ?User $actor = null): void
    {
        if (! $user || ! $user->is_active || ($actor && $actor->id === $user->id) || $user->organization_id !== $this->tenant->id()) {
            return;
        }
        StaffNotification::create([
            'branch_id' => $branchId, 'user_id' => $user->id, 'type' => $type, 'title' => $title,
            'body' => $body ? mb_substr($body, 0, 500) : null, 'link' => $link, 'data' => $data ?: null,
        ]);
    }

    public function toDesk(?int $branchId, string $type, string $title, ?string $body = null, ?string $link = null, array $data = [], ?User $actor = null): void
    {
        foreach ($this->deskUsers($branchId) as $user) {
            $this->toUser($user, $type, $title, $body, $link, $data, $branchId, $actor);
        }
    }

    /** A cancelled future appointment leaves a free slot: tell the desk if someone is waiting for one like it. */
    public function freeSlot(Appointment $appointment): void
    {
        if (! $appointment->starts_at->isFuture()) {
            return;
        }
        $tz = $this->tenant->organization()?->timezone ?: config('app.timezone');
        $at = $appointment->starts_at->copy()->setTimezone($tz);
        $waiting = WaitlistEntry::withoutGlobalScope(BranchScope::class)->where('status', 'waiting')
            ->where(fn ($q) => $q->where('branch_id', $appointment->branch_id)->orWhereNull('branch_id'))
            ->where(fn ($q) => $q->where('doctor_id', $appointment->doctor_id)->orWhereNull('doctor_id'))
            ->where(fn ($q) => $q->whereNull('from_date')->orWhereDate('from_date', '<=', $at->toDateString()))
            ->where(fn ($q) => $q->whereNull('to_date')->orWhereDate('to_date', '>=', $at->toDateString()))
            ->whereIn('period', ['any', $at->hour < 14 ? 'morning' : 'evening'])->count();
        if ($waiting > 0) {
            $this->toDesk($appointment->branch_id, 'waitlist.slot', 'موعد شاغر وفي الانتظار '.$waiting,
                $appointment->doctor?->name.' — '.$at->format('Y-m-d H:i'), '/app/waitlist?doctor='.$appointment->doctor_id, ['appointment_id' => $appointment->id]);
        }
    }

    /** @return Collection<int, User> */
    public function deskUsers(?int $branchId): Collection
    {
        return User::where('organization_id', $this->tenant->id())->where('user_type', 'staff')->where('is_active', true)
            ->with('roles')->get()
            ->filter(fn (User $u) => $u->hasPermission('invoices.create')
                && ($branchId === null || $u->hasAllBranches() || $u->branches()->where('branches.id', $branchId)->exists()))
            ->values();
    }
}
