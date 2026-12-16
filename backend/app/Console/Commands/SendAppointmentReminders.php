<?php

namespace App\Console\Commands;

use App\Models\Organization;
use App\Services\ReminderService;
use Illuminate\Console\Command;
use Throwable;

class SendAppointmentReminders extends Command
{
    protected $signature = 'reminders:send';

    protected $description = 'Send the appointment reminders that are due, for every active organization that turned them on';

    public function handle(ReminderService $reminders): int
    {
        $total = ['sent' => 0, 'failed' => 0];
        Organization::where('status', Organization::STATUS_ACTIVE)->whereNotNull('settings')->with('currentSubscription')->each(function (Organization $org) use ($reminders, &$total) {
            if (! $org->setting('reminders')['enabled'] || ! $org->hasValidSubscription()) {
                return;
            }
            try {
                $result = $reminders->sendDue($org);
                $total['sent'] += $result['sent'];
                $total['failed'] += $result['failed'];
            } catch (Throwable $e) {
                report($e); // one organization's problem must not stop the others
            }
        });
        $this->info("sent: {$total['sent']}, failed: {$total['failed']}");

        return self::SUCCESS;
    }
}
