<?php

namespace App\Services\Legacy;

use App\Models\Appointment;
use App\Models\Branch;
use App\Models\InventoryItem;
use App\Models\Invoice;
use App\Models\Organization;
use App\Models\Patient;
use App\Models\Service;
use App\Models\User;
use App\Services\BillingService;
use App\Services\FinanceService;
use App\Services\InventoryService;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

/**
 * Imports an export of the old React + Firebase dental app into ONE organization.
 *
 * Input (see tools/firebase-export): {"format":"firebase-dental-v1", "branches":[{"id","name",
 * "collections":{"patients","products","invoices","expenses","appointments"}}]}; every doc carries its "id".
 *
 * Rules:
 *  - Idempotent: each source doc is recorded in legacy_imports and skipped on a re-run.
 *  - Everything goes through the domain services (numbers, totals, allocations, audit), dated
 *    with the ORIGINAL dates; nothing is invented (an unknown doctor stays empty + noted).
 *  - A failing document is reported and skipped (its own savepoint); a plan limit aborts.
 *  - dry-run = the whole import inside one transaction that is rolled back.
 */
class FirebaseImporter
{
    public const FORMAT = 'firebase-dental-v1';

    protected const SOURCE = 'firebase';

    protected Organization $org;

    protected User $actor;

    /** @var array<string, array{created:int, skipped:int, failed:int}> */
    public array $counts = [];

    /** @var list<string> */
    public array $warnings = [];

    /** @var array<string, int> normalized patient name → patient id (current branch) */
    protected array $patientsByName = [];

    /** @var array<string, int> normalized name → service id */
    protected array $servicesByName = [];

    /** @var array<string, int>|null normalized name → doctor user id */
    protected ?array $doctors = null;

    /** @var array<string, true> */
    protected array $unknownDoctors = [];

    public function __construct(
        protected TenantContext $tenant,
        protected BillingService $billing,
        protected FinanceService $finance,
        protected InventoryService $inventory,
    ) {}

    public function run(Organization $org, User $actor, array $export, bool $dryRun = false): void
    {
        if (($export['format'] ?? null) !== self::FORMAT || ! is_array($export['branches'] ?? null)) {
            throw new RuntimeException('Unsupported file: expected format "'.self::FORMAT.'" with a "branches" list.');
        }
        if ($actor->organization_id !== $org->id) {
            throw new RuntimeException('The acting user does not belong to this organization.');
        }

        $this->org = $org;
        $this->actor = $actor;
        $previousResolver = request()->getUserResolver();
        request()->setUserResolver(fn () => $actor); // audit entries name the importing user

        try {
            $this->tenant->forOrganization($org, function () use ($export, $dryRun) {
                DB::beginTransaction();
                try {
                    foreach ($export['branches'] as $branch) {
                        $this->importBranch($branch);
                    }
                    if ($this->unknownDoctors) {
                        $this->warn('Doctors not found in the organization (invoices kept without a doctor; appointments skipped): '.implode('، ', array_keys($this->unknownDoctors)));
                    }
                    $dryRun ? DB::rollBack() : DB::commit();
                } catch (Throwable $e) {
                    DB::rollBack();
                    throw $e;
                }
            });
        } finally {
            request()->setUserResolver($previousResolver);
        }
    }

    // ------------------------------------------------------------------ branches

    protected function importBranch(array $source): void
    {
        $sourceId = (string) ($source['id'] ?? 'main');
        $branch = $this->resolveBranch($source);
        $docs = $source['collections'] ?? [];
        $this->patientsByName = [];

        foreach ($docs['products'] ?? [] as $doc) {
            ($doc['type'] ?? 'service') === 'material' ? $this->importMaterial($sourceId, $doc) : $this->importService($sourceId, $doc);
        }
        foreach ($docs['patients'] ?? [] as $doc) {
            if (in_array($doc['type'] ?? 'patient', ['supplier'], true)) {
                continue;
            }
            $this->importPatient($sourceId, $branch, $doc);
        }

        // Chronological, so the new document numbers follow the original order.
        $invoices = collect($docs['invoices'] ?? [])->sortBy(fn ($d) => $this->date($d['date'] ?? $d['createdAt'] ?? null)?->getTimestamp() ?? 0)->values();
        foreach ($invoices as $doc) {
            $kind = $doc['invoiceType'] ?? 'dental';
            if ($kind === 'appointment') {
                $this->importAppointment($sourceId, $branch, $doc, 'invoice');
            } elseif ($kind === 'return') {
                $this->bump('return_document', 'skipped'); // represented by voiding the original invoice
            } elseif (! empty($doc['isDebtPayment'])) {
                continue; // after all invoices exist
            } else {
                $this->importInvoice($sourceId, $branch, $doc);
            }
        }
        foreach ($invoices->filter(fn ($d) => ! empty($d['isDebtPayment'])) as $doc) {
            $this->importDebtPayment($sourceId, $branch, $doc);
        }

        foreach ($docs['appointments'] ?? [] as $doc) {
            $this->importAppointment($sourceId, $branch, $doc, 'appointment');
        }
        foreach ($docs['expenses'] ?? [] as $doc) {
            $this->importExpense($sourceId, $branch, $doc);
        }
    }

    protected function resolveBranch(array $source): Branch
    {
        $name = $this->norm($source['name'] ?? '');
        $branches = Branch::orderByDesc('is_main')->orderBy('id')->get();
        $match = $name !== '' ? $branches->first(fn ($b) => $this->norm($b->name) === $name) : null;
        if (! $match) {
            $match = $branches->first() ?? throw new RuntimeException('The organization has no branch.');
            $this->warn('Branch "'.($source['name'] ?? $source['id'] ?? '?')."\" not found by name; imported into \"{$match->name}\".");
        }

        return $match;
    }

    // ------------------------------------------------------------------ catalog

    protected function importService(string $branchId, array $doc): void
    {
        $this->attempt('service', $branchId, $doc, function () use ($doc) {
            $name = Str::limit(Str::squish((string) ($doc['name'] ?? '')), 150, '');
            if ($name === '') {
                throw new RuntimeException('service without a name');
            }
            $existing = Service::where('name', $name)->first();
            $service = $existing ?? Service::create([
                'name' => $name,
                'category' => $this->str($doc['category'] ?? null, 60),
                'price' => BillingService::money(BillingService::cents($doc['price'] ?? $doc['salePrice'] ?? 0)),
                'duration_minutes' => max(5, min(720, (int) ($doc['duration'] ?? 30) ?: 30)),
                'is_active' => true,
            ]);
            $this->servicesByName[$this->norm($name)] = $service->id;

            return $service;
        }, function (int $id) use ($doc) {
            $this->servicesByName[$this->norm((string) ($doc['name'] ?? ''))] = $id;
        });
    }

    protected function importMaterial(string $branchId, array $doc): void
    {
        $this->attempt('material', $branchId, $doc, function () use ($doc) {
            $name = Str::limit(Str::squish((string) ($doc['name'] ?? '')), 150, '');
            if ($name === '') {
                throw new RuntimeException('material without a name');
            }
            $item = InventoryItem::create([
                'name' => $name,
                'category' => $this->str($doc['category'] ?? null, 60),
                'unit' => 'piece',
                'min_quantity' => max(0, (float) ($doc['reorderLevel'] ?? 0)),
                'notes' => $this->str($doc['description'] ?? null, 1000),
                'is_active' => true,
            ]);
            $qty = (float) ($doc['quantity'] ?? 0);
            if ($qty > 0) {
                $this->inventory->move($item, ['type' => 'adjustment', 'counted_quantity' => $qty, 'notes' => 'رصيد افتتاحي — مستورد من النظام القديم'], $this->actor);
            }
            $cost = BillingService::cents($doc['cost'] ?? $doc['purchasePrice'] ?? 0);
            if ($cost > 0) {
                $item->refresh()->forceFill(['average_cost' => BillingService::money($cost)])->save();
            }

            return $item;
        });
    }

    // ------------------------------------------------------------------ patients

    protected function importPatient(string $branchId, Branch $branch, array $doc): void
    {
        $name = $this->norm($doc['name'] ?? '');
        $this->attempt('patient', $branchId, $doc, function () use ($doc, $branch, $name) {
            if ($name === '') {
                throw new RuntimeException('patient without a name');
            }
            if (isset($this->patientsByName[$name])) {
                $this->warn("Two patients named \"{$doc['name']}\": invoices are matched by name, so they go to the first one.");
            }

            return $this->createPatient($doc, $branch);
        }, function (int $id) use ($name) {
            $this->patientsByName[$name] ??= $id;
        });
    }

    /** The patient an invoice/appointment names; created (from the embedded patientInfo) if unknown. */
    protected function patientFor(string $branchId, Branch $branch, array $doc): int
    {
        $info = is_array($doc['patientInfo'] ?? null) ? $doc['patientInfo'] : [];
        $raw = $doc['patientName'] ?? $doc['customerName'] ?? $info['name'] ?? '';
        $name = $this->norm($raw);
        if ($name === '') {
            throw new RuntimeException('no patient name');
        }
        if (isset($this->patientsByName[$name])) {
            return $this->patientsByName[$name];
        }

        $key = 'name:'.$name;
        $id = $this->mapped('patient', "{$branchId}/{$key}");
        if (! $id) {
            $id = $this->createPatient(['name' => $raw, ...$info], $branch)->id;
            $this->remember('patient', "{$branchId}/{$key}", Patient::class, $id);
            $this->bump('patient', 'created');
        }

        return $this->patientsByName[$name] = $id;
    }

    protected function createPatient(array $doc, Branch $branch): Patient
    {
        $max = $this->org->currentSubscription?->plan?->max_patients;
        if ($max !== null && Patient::count() >= $max) {
            throw new ImportAborted("The plan's patient limit ({$max}) is reached. Upgrade the plan, then re-run (already imported records are skipped).");
        }

        $parts = explode(' ', Str::squish((string) $doc['name']), 2);
        $dob = $this->date($doc['dateOfBirth'] ?? null);
        $blood = in_array($doc['bloodType'] ?? null, ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'], true) ? $doc['bloodType'] : null;

        $patient = new Patient([
            'branch_id' => $branch->id,
            'first_name' => Str::limit($parts[0], 80, ''),
            'last_name' => isset($parts[1]) ? Str::limit($parts[1], 80, '') : null,
            'gender' => $this->gender($doc['gender'] ?? null),
            'date_of_birth' => $dob && $dob->isPast() ? $dob->toDateString() : null,
            'phone' => $this->str($doc['phone'] ?? null, 30),
            'email' => filter_var($doc['email'] ?? null, FILTER_VALIDATE_EMAIL) ? Str::limit($doc['email'], 150, '') : null,
            'blood_type' => $blood,
            'address' => $this->str($doc['address'] ?? null, 255),
            'notes' => $this->patientNotes($doc),
            'allergies' => $this->str($doc['allergies'] ?? null, 1000),
            'chronic_diseases' => $this->str($doc['chronicDiseases'] ?? null, 1000),
            'current_medications' => $this->str($doc['currentMedications'] ?? null, 1000),
            'medical_history' => implode("\n", array_filter([
                $this->str($doc['medicalHistory'] ?? null, 2400),
                ($surgeries = $this->str($doc['previousSurgeries'] ?? null, 2400)) ? "عمليات سابقة: {$surgeries}" : null,
            ])) ?: null,
            'emergency_contact_name' => $this->str($doc['emergencyContact'] ?? null, 100),
            'emergency_contact_phone' => $this->str($doc['emergencyPhone'] ?? null, 30),
        ]);
        $patient->file_number = $this->nextFileNumber();
        $patient->created_by = $this->actor->id;
        if ($created = $this->date($doc['createdAt'] ?? $doc['firstPurchaseDate'] ?? null)) {
            $patient->created_at = $created;
        }
        $patient->save();

        return $patient;
    }

    /** Legacy fields without a column are kept, labelled, in the patient's notes. */
    protected function patientNotes(array $doc): ?string
    {
        $labels = [
            'age' => 'العمر عند التسجيل', 'occupation' => 'المهنة', 'notes' => 'ملاحظات',
        ];
        $lines = [];
        foreach ($labels as $key => $label) {
            $v = is_scalar($doc[$key] ?? null) ? trim((string) $doc[$key]) : '';
            if ($v !== '') {
                $lines[] = "{$label}: {$v}";
            }
        }

        return $lines ? Str::limit("[مستورد من النظام القديم]\n".implode("\n", $lines), 5000, '') : null;
    }

    protected function nextFileNumber(): string
    {
        $last = Patient::withTrashed()->lockForUpdate()->where('file_number', 'like', 'P-%')->orderByDesc('id')->value('file_number');

        return 'P-'.str_pad((string) (($last ? (int) substr($last, 2) : 0) + 1), 6, '0', STR_PAD_LEFT);
    }

    // ------------------------------------------------------------------ billing

    protected function importInvoice(string $branchId, Branch $branch, array $doc): void
    {
        $this->attempt('invoice', $branchId, $doc, function () use ($branchId, $branch, $doc) {
            $date = $this->date($doc['date'] ?? $doc['createdAt'] ?? null) ?? throw new RuntimeException('invoice without a date');
            $patientId = $this->patientFor($branchId, $branch, $doc);
            [$doctorId, $doctorNote] = $this->doctor($doc['doctorName'] ?? null);
            $pct = (float) ($doc['doctorCasePercentage'] ?? 0);

            $items = [];
            foreach ((array) ($doc['items'] ?? []) as $item) {
                $isService = ($item['type'] ?? 'service') !== 'material';
                $items[] = array_filter([
                    'service_id' => $isService ? ($this->servicesByName[$this->norm($item['name'] ?? '')] ?? null) : null,
                    'description' => Str::limit(Str::squish((string) ($item['name'] ?? 'بند')) ?: 'بند', 255, ''),
                    'quantity' => max(0.01, (float) ($item['quantity'] ?? 1)),
                    'unit_price' => max(0, (float) ($item['price'] ?? $item['salePrice'] ?? 0)),
                    'tooth_number' => $this->str($item['toothNumber'] ?? null, 10),
                    // The old per-invoice doctor percentage applied to treatments, not materials.
                    'fixed_commission_rate' => $pct > 0 ? BillingService::money(BillingService::cents($isService ? $pct : 0)) : null,
                ], fn ($v) => $v !== null);
            }
            $total = BillingService::cents($doc['total'] ?? 0);
            if (! $items) {
                $items[] = ['description' => 'خدمات (مستورد)', 'quantity' => 1, 'unit_price' => BillingService::money($total)];
            }
            $subtotal = array_sum(array_map(fn ($i) => (int) round($i['quantity'] * 100) * BillingService::cents($i['unit_price']) / 100, $items));
            $discount = max(0, (int) round($subtotal) - $total);
            if ($total > $subtotal) {
                $this->warn('Invoice '.($doc['invoiceNumber'] ?? $doc['id']).': old total '.BillingService::money($total).' is above its items; imported at the items total.');
            }

            $number = (string) ($doc['invoiceNumber'] ?? $doc['id']);
            $invoice = $this->billing->createInvoice([
                'branch_id' => $branch->id,
                'patient_id' => $patientId,
                'doctor_id' => $doctorId,
                'issued_at' => $date,
                'number_date' => $date,
                'discount' => BillingService::money($discount),
                'notes' => trim("مستورد من النظام القديم — فاتورة رقم {$number}".($doctorNote ? "\n{$doctorNote}" : '').(filled($doc['medicalInstructions'] ?? null) ? "\nتعليمات: {$doc['medicalInstructions']}" : '')),
                'items' => $items,
                'apply_credit' => false,
                'auto_tax' => false, // the old system's totals stay as they were
            ], $this->actor);

            $returned = ($doc['returnStatus'] ?? null) === 'returned' || ($doc['status'] ?? null) === 'returned';
            if ($returned) {
                $this->billing->voidInvoice($invoice, 'مرتجع في النظام القديم', $this->actor);

                return $invoice;
            }

            $paid = min(BillingService::cents($doc['paidAmount'] ?? 0), BillingService::cents($invoice->total));
            if ($paid > 0) {
                $this->billing->recordPayment([
                    'branch_id' => $branch->id,
                    'patient_id' => $patientId,
                    'amount' => BillingService::money($paid),
                    'method' => $this->paymentMethod($doc['paymentMethod'] ?? null),
                    'invoice_ids' => [$invoice->id],
                    'paid_at' => $date,
                    'number_date' => $date,
                    'reference' => Str::limit($number, 100, ''),
                    'notes' => 'دفعة مستوردة من النظام القديم',
                ], $this->actor);
            }

            return $invoice;
        });
    }

    protected function importDebtPayment(string $branchId, Branch $branch, array $doc): void
    {
        $this->attempt('payment', $branchId, $doc, function () use ($branchId, $branch, $doc) {
            $invoiceId = $this->mapped('invoice', $branchId.'/'.($doc['originalInvoiceId'] ?? ''));
            $invoice = $invoiceId ? Invoice::find($invoiceId) : null;
            if (! $invoice) {
                throw new RuntimeException('debt payment for an invoice that was not imported ('.($doc['originalInvoiceNumber'] ?? '?').')');
            }
            $amount = BillingService::cents($doc['paidAmount'] ?? $doc['total'] ?? 0);
            if ($amount <= 0) {
                throw new RuntimeException('debt payment without an amount');
            }
            $date = $this->date($doc['date'] ?? $doc['createdAt'] ?? null) ?? now();

            // Anything above the invoice balance stays as patient credit, exactly as the money was received.
            return $this->billing->recordPayment([
                'branch_id' => $branch->id,
                'patient_id' => $invoice->patient_id,
                'amount' => BillingService::money($amount),
                'method' => $this->paymentMethod($doc['paymentMethod'] ?? null),
                'invoice_ids' => [$invoice->id],
                'paid_at' => $date,
                'number_date' => $date,
                'reference' => Str::limit((string) ($doc['invoiceNumber'] ?? ''), 100, '') ?: null,
                'notes' => 'تسديد دين مستورد من النظام القديم',
            ], $this->actor);
        });
    }

    protected function importExpense(string $branchId, Branch $branch, array $doc): void
    {
        $this->attempt('expense', $branchId, $doc, function () use ($branch, $doc) {
            $amount = BillingService::cents($doc['amount'] ?? 0);
            if ($amount <= 0) {
                throw new RuntimeException('expense without an amount');
            }
            $date = $this->date($doc['date'] ?? $doc['createdAt'] ?? null) ?? throw new RuntimeException('expense without a date');
            $category = $this->str($doc['category'] ?? null, 60) ?? 'أخرى';

            return $this->finance->createExpense([
                'branch_id' => $branch->id,
                'spent_on' => $date->toDateString(),
                'number_date' => $date,
                'category' => $category,
                'description' => $this->str($doc['description'] ?? null, 255) ?? $category,
                'amount' => BillingService::money($amount),
                'method' => match ($this->norm($doc['paymentMethod'] ?? 'cash')) {
                    'cash' => 'cash', 'card' => 'card', 'transfer', 'bank', 'bank_transfer' => 'bank_transfer', 'check', 'cheque' => 'cheque', default => 'other',
                },
                'notes' => $this->str(trim('مستورد من النظام القديم. '.($doc['notes'] ?? '').(filled($doc['workerName'] ?? null) ? " (سجّله: {$doc['workerName']})" : '')), 1000),
            ], $this->actor);
        });
    }

    // ------------------------------------------------------------------ appointments

    protected function importAppointment(string $branchId, Branch $branch, array $doc, string $kind): void
    {
        $this->attempt('appointment', $branchId, $doc, function () use ($branchId, $branch, $doc) {
            [$doctorId] = $this->doctor($doc['doctorName'] ?? null);
            if (! $doctorId) {
                throw new RuntimeException('appointment without a known doctor ('.($doc['doctorName'] ?? '—').')');
            }
            $day = $doc['appointmentDate'] ?? $doc['date'] ?? null;
            $time = $doc['appointmentTime'] ?? $doc['time'] ?? null;
            $start = $this->date(is_string($day) && is_string($time) && $time !== '' ? substr($day, 0, 10).' '.$time : $day)
                ?? throw new RuntimeException('appointment without a date');
            $minutes = max(5, min(720, (int) ($doc['duration'] ?? 30) ?: 30));

            $appointment = new Appointment([
                'branch_id' => $branch->id,
                'patient_id' => $this->patientFor($branchId, $branch, $doc),
                'doctor_id' => $doctorId,
                'starts_at' => $start,
                'ends_at' => $start->addMinutes($minutes),
                'notes' => $this->str(trim('مستورد من النظام القديم. '.($doc['notes'] ?? '')), 1000),
            ]);
            $appointment->status = in_array($doc['status'] ?? null, Appointment::STATUSES, true) ? $doc['status'] : 'scheduled';
            $appointment->created_by = $this->actor->id;
            $appointment->save();

            return $appointment;
        }, null, $kind === 'invoice' ? 'appointment-invoice' : 'appointment');
    }

    // ------------------------------------------------------------------ helpers

    /**
     * Import one source doc in its own savepoint: skip if already imported, record success,
     * report (and skip) a failure. ImportAborted stops the whole run.
     */
    protected function attempt(string $type, string $branchId, array $doc, callable $create, ?callable $onExisting = null, ?string $sourceType = null): void
    {
        $sourceType ??= $type;
        $docId = (string) ($doc['id'] ?? '');
        if ($docId === '') {
            $this->bump($type, 'failed');
            $this->warn("{$type}: a document without an id was skipped.");

            return;
        }
        $sourceId = "{$branchId}/{$docId}";

        if ($id = $this->mapped($sourceType, $sourceId)) {
            $this->bump($type, 'skipped');
            $onExisting && $onExisting($id);

            return;
        }

        try {
            $model = DB::transaction(function () use ($create, $sourceType, $sourceId) {
                $model = $create();
                $this->remember($sourceType, $sourceId, $model::class, $model->getKey());

                return $model;
            });
            $this->bump($type, 'created');
            $onExisting && $onExisting($model->getKey());
        } catch (ImportAborted $e) {
            throw $e;
        } catch (Throwable $e) {
            $this->bump($type, 'failed');
            $message = $e instanceof ValidationException ? collect($e->errors())->flatten()->implode(' ') : $e->getMessage();
            $this->warn("{$type} {$docId}: {$message}");
        }
    }

    protected function mapped(string $type, string $sourceId): ?int
    {
        $id = DB::table('legacy_imports')->where([
            'organization_id' => $this->org->id, 'source' => self::SOURCE, 'source_type' => $type, 'source_id' => $sourceId,
        ])->value('target_id');

        return $id ? (int) $id : null;
    }

    protected function remember(string $type, string $sourceId, string $targetType, int $targetId): void
    {
        DB::table('legacy_imports')->insert([
            'organization_id' => $this->org->id, 'source' => self::SOURCE, 'source_type' => $type, 'source_id' => $sourceId,
            'target_type' => (new $targetType)->getMorphClass(), 'target_id' => $targetId, 'created_at' => now(),
        ]);
    }

    /** @return array{0: ?int, 1: ?string} doctor id, or a note naming the unknown legacy doctor */
    protected function doctor(?string $name): array
    {
        $key = $this->norm($name ?? '');
        if ($key === '') {
            return [null, null];
        }
        if ($this->doctors === null) {
            $this->doctors = [];
            $staff = User::where('organization_id', $this->org->id)->where('user_type', User::TYPE_STAFF)->with('roles:id,code')->get();
            // Users holding the doctor role win over other staff with the same name.
            foreach ($staff->sortBy(fn ($u) => $u->hasRole('doctor') ? 0 : 1) as $user) {
                $this->doctors[$this->norm($user->name)] ??= $user->id;
            }
        }
        if (isset($this->doctors[$key])) {
            return [$this->doctors[$key], null];
        }
        $this->unknownDoctors[$name] = true;

        return [null, "الطبيب في النظام القديم: {$name}"];
    }

    protected function paymentMethod(?string $method): string
    {
        return match ($this->norm($method ?? 'cash')) {
            'cash' => 'cash', 'card' => 'card', 'transfer', 'bank', 'bank_transfer' => 'bank_transfer', 'insurance' => 'insurance', default => 'other',
        };
    }

    protected function gender(mixed $v): ?string
    {
        return match ($this->norm((string) $v)) {
            'male', 'm', 'ذكر' => 'male', 'female', 'f', 'أنثى', 'انثى' => 'female', default => null,
        };
    }

    /** ISO strings, "Y-m-d", Firestore {_seconds}/{seconds}, epoch milliseconds. */
    protected function date(mixed $v): ?CarbonImmutable
    {
        try {
            return match (true) {
                is_array($v) && isset($v['_seconds']) => CarbonImmutable::createFromTimestamp((int) $v['_seconds']),
                is_array($v) && isset($v['seconds']) => CarbonImmutable::createFromTimestamp((int) $v['seconds']),
                is_int($v) || is_float($v) => CarbonImmutable::createFromTimestampMs((int) $v),
                is_string($v) && trim($v) !== '' => CarbonImmutable::parse($v)->setTimezone(config('app.timezone')),
                default => null,
            };
        } catch (Throwable) {
            return null;
        }
    }

    protected function str(mixed $v, int $max): ?string
    {
        $s = is_scalar($v) ? trim((string) $v) : '';

        return $s === '' ? null : Str::limit($s, $max, '');
    }

    protected function norm(mixed $v): string
    {
        return Str::lower(Str::squish((string) $v));
    }

    protected function bump(string $type, string $what): void
    {
        $this->counts[$type] ??= ['created' => 0, 'skipped' => 0, 'failed' => 0];
        $this->counts[$type][$what]++;
    }

    protected function warn(string $message): void
    {
        $this->warnings[] = $message;
    }
}
