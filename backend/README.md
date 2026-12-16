# Medical Platform API (Laravel)

Multi-tenant backend for clinics, beauty centers, polyclinics (مصحات), labs and, later, hospitals.
Serves the React web app now and the Flutter doctor/patient apps later through the same `/api/v1`.


## Setup (development)

Requirements: PHP 8.3+ (pdo_mysql, pdo_sqlite, mbstring, intl, bcmath), Composer.
Composer is installed at `composer.phar`; run it as `php composer.phar ...`.

```powershell
cd backend
php composer.phar install
copy .env.example .env      # only on a fresh checkout
php artisan key:generate    # only on a fresh checkout
```

Set the first super admin in `.env` (password: at least 12 characters):

```
SUPER_ADMIN_EMAIL=you@example.com
SUPER_ADMIN_PASSWORD=...
```

```powershell
php artisan migrate --seed
php artisan serve
```

Then delete `SUPER_ADMIN_PASSWORD` from `.env`. The seeder never creates a super admin without these
variables, and no super admin password is hard-coded.

To create demo accounts for all eight organization roles and all three platform roles, enable
`DEMO_ACCOUNTS=true` in a `local` or `testing` environment and run `php artisan db:seed`.
The shared password defaults to `12345678` (override with `DEMO_ACCOUNTS_PASSWORD`). Demo accounts
are opt-in and are never seeded in other environments. Their login emails are:

| Role | Email |
|---|---|
| Organization owner | `demo.owner@example.test` |
| Branch manager | `demo.manager@example.test` |
| Doctor | `demo.doctor@example.test` |
| Nurse | `demo.nurse@example.test` |
| Receptionist | `demo.reception@example.test` |
| Accountant | `demo.accountant@example.test` |
| Inventory manager | `demo.inventory@example.test` |
| Employee | `demo.employee@example.test` |
| Platform super admin | `demo.platform-admin@example.test` |
| Platform support | `demo.platform-support@example.test` |
| Platform finance | `demo.platform-finance@example.test` |

### Switching to MySQL

Development uses SQLite (`database/database.sqlite`). For MySQL 8 set in `.env`:

```
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=medical_platform
DB_USERNAME=...
DB_PASSWORD=...
```

and run `php artisan migrate --seed`. All migrations use portable column types and real foreign keys.

### Tests

```powershell
php artisan test
```

Tests run on in-memory SQLite. They cover login and rate limiting, tenant isolation, organization
provisioning per type, suspension and expiry, plan limits, coupons, roles and support tickets.

## How multi-tenancy works

- One database. Every organization-owned table has `organization_id` (FK, leading index column).
- Models use the `BelongsToOrganization` trait, which adds a **fail-closed** global scope. With no tenant
  set, queries return nothing, so forgetting to scope cannot leak data.
- The `tenant` middleware takes the organization **from the logged-in user**, never from the request.
  It also blocks suspended organizations (423), expired subscriptions (402) and inactive branches.
  It runs before route-model binding, so another organization's record ID is a 404.
- `organization_id` cannot be mass-assigned or changed after creation.
- Platform accounts (`user_type=platform`) only reach `/api/v1/platform/*`. They cannot call the
  tenant API, so the super admin sees patient data only as aggregate counts.

## Branches (multi-branch access)

- A staff member works in one or more branches (`branch_user`). `users.branch_id` is their
  **default** branch and is always one of them.
- The tenant permission `branches.all` ("access all branches") gives every branch of the organization.
  org_owner has it. Branch managers and everyone else are limited to their assigned, **active** branches.
- **One branch at a time.** The app never mixes branches: every request works inside ONE branch
  (`X-Branch-Id`; absent = the user's default branch). `ResolveTenant` only accepts a branch the
  server says the user has (otherwise 403 `branch_forbidden`). Dashboard, lists, reports and stock
  all follow the selected branch.
  A staff member whose branches are all inactive gets 423 `branch_inactive`.
- Models with `BelongsToBranch` get a branch global scope and refuse writes into another branch (403):
  appointments, invoices, payments, expenses, lab orders, prescriptions, therapy courses, admissions,
  insurance claims. Cash accounts and wards with `branch_id = NULL` are shared by every branch.
  New records without a `branch_id` get the selected branch, then the user's default branch.
- Patient files are shared by the whole organization so a patient never gets a second file. The patient
  list shows the current branch(es); a search covers the organization. Records inside the file stay
  branch-scoped.
- No escalation: without `branches.all`, a user who manages staff only sees/edits staff of their
  branches, can only assign their branches, cannot edit someone with `branches.all`, and nobody can
  give a role or create a role with permissions they do not hold themselves.
- `GET /me` returns `context.all_branches`, `context.branches` and `context.home_branch_id`.
- Inventory is per branch (`inventory_items.branch_id`, `stock_movements.branch_id`).
- Migration `2026_12_03_000200` gave every branch-owned row without a branch the main branch, so
  nothing disappears in single-branch mode.

## Doctor share per case, retail products

- The doctor's share is chosen **per invoice** (`invoices.commission_rate`): required when the
  invoice has a doctor, 35–70 % in steps of 5. It is frozen on every service line. The old
  per-doctor / per-service default rates are no longer used for new invoices (columns kept for history).
- Retail products (`inventory_items.is_product`, with barcode, brand, purchase price, sell price,
  expiry) are sold as invoice lines with `kind = product`. They leave the branch stock with the sale
  (`sale` movement), come back if the invoice is voided (`sale_return`), keep their cost at sale
  (`unit_cost`), never pay a doctor share and are not in the doctor's commission base.
- The financial report shows services revenue, product sales, product cost and product profit apart.
- `GET sellable-products` lists the current branch's products in stock for the invoice form
  (needs `invoices.create`, not inventory rights).
- Migration `2026_12_03_000100` is additive: existing staff get their current branch (or the main
  branch if they had none) and every org_owner role gets `branches.all`.

## Organization types → modules → screens

`organization_types`, `modules` and `plans` are data, not code (see `database/seeders/CatalogSeeder.php`).
An organization's enabled modules = **(type's modules ∩ plan's modules)** + core modules. The super
admin can override them per organization. `GET /api/v1/me` returns `context.modules` and
`context.permissions`, and the frontend builds its menu from that. The backend rejects disabled
modules (`module:` middleware) and only grants permissions of enabled modules.

| Type | Specialty modules |
|---|---|
| dental_clinic | dental_chart, insurance, inventory, assets |
| beauty_center | aesthetics, inventory, assets |
| polyclinic (مصحة) | inpatient (wards/beds/admissions), laboratory, pharmacy, physiotherapy, dental_chart |
| general_clinic / physiotherapy_center / laboratory / hospital | see `CatalogSeeder::TYPES` |

## Roles and permissions

Permission catalog: `config/permissions.php` (`module.action` codes). Each new organization gets the
default roles: org_owner, branch_manager, doctor, nurse, receptionist, accountant, inventory_manager
and employee. It can edit them or add custom roles. Checks happen on the server via
`$this->authorize('patients.create')` (a Gate hook maps permission codes to the user's roles).

## API (v1)

All responses are JSON. Lists accept `?search=&filter[field]=&sort=-created_at&per_page=` (max 100).
Validation errors use Laravel's format: `{message, errors}`. Tenant/account blocks include a `code`.

**Auth**: `POST auth/login` {email, password, device_name} → Bearer token · `POST auth/logout` · `GET me` ·
`GET auth/portal/invite?token=` · `POST auth/portal/activate` {token, password, password_confirmation} (patient sets their password from the one-time link)

**Platform** (`/platform`, super admin / support / finance roles):
`GET dashboard` · `GET catalog` · `PATCH organization-types/{id}` ·
`GET|POST organizations` · `GET|PATCH organizations/{id}` · `POST organizations/{id}/suspend|activate` ·
`POST organizations/{id}/subscriptions` · `PATCH organizations/{id}/subscription` (end date) ·
`PUT organizations/{id}/modules` · `POST organizations/{id}/payments` ·
`GET|POST plans` · `PATCH|DELETE plans/{id}` · `GET subscriptions` · `POST subscriptions/{id}/cancel` ·
`GET payments` · `POST payments/{id}/refund` · `GET|POST coupons` · `PATCH coupons/{id}` ·
`GET|POST users` · `PATCH users/{id}/active` · `POST users/{id}/password-reset|revoke-sessions` ·
`GET login-activity` · `GET support-tickets` · `GET|PATCH support-tickets/{id}` ·
`POST support-tickets/{id}/replies` · `GET audit-logs`

**Tenant** (staff of an organization):
`GET|POST branches` · `PATCH branches/{id}` · `GET|POST roles` · `PATCH|DELETE roles/{id}` ·
`GET|POST staff` · `PATCH staff/{id}` · `GET|POST support-tickets` · `GET support-tickets/{id}` ·
`POST support-tickets/{id}/replies` · `GET|POST patients` · `GET|PATCH|DELETE patients/{id}` (delete = archive)

**Appointments**: `GET doctors` · `GET appointments/availability?doctor_id=&date=Y-m-d&slot_minutes=` ·
`GET|POST appointments` (`?from=&to=&filter[doctor_id]=`) · `GET|PATCH appointments/{id}` · `POST appointments/{id}/status` {status, reason}

**Billing**: `GET|POST services` · `PATCH|DELETE services/{id}` · `GET|POST invoices` · `GET invoices/{id}` ·
`POST invoices/{id}/void` {reason} · `GET|POST payments` · `GET payments/{id}` · `POST payments/{id}/void` {reason} ·
`GET patients/{id}/account` (balance, credit, open invoices) · `GET patients/{id}/statement?from=&to=`

**Settings & commissions**: `GET|PATCH settings` · `POST|DELETE settings/logo` · `GET reports/commissions`

**Laboratory** (`module:laboratory`): `GET|POST lab-tests` · `PATCH lab-tests/{id}` · `GET lab-orders` · `GET|POST patients/{id}/lab-orders` ·
`GET lab-orders/{id}` · `POST lab-orders/{id}/collect|complete|cancel|bill` · `PUT lab-orders/{id}/results` · `POST lab-orders/{id}/items/{item}/amend` (reason, history kept)

**Insurance** (`module:insurance`): `GET|POST insurance-companies` · `PATCH insurance-companies/{id}` · `GET|POST patients/{id}/insurances` · `PATCH patient-insurances/{id}` ·
`GET|POST insurance-claims` · `GET insurance-claims/{id}` · `POST insurance-claims/{id}/submit|respond|payments|cancel`

**Pharmacy** (`module:pharmacy`): `GET medicines` · `GET prescriptions` · `GET|POST patients/{id}/prescriptions` · `GET prescriptions/{id}` · `POST prescriptions/{id}/dispense|cancel`

**Physiotherapy / aesthetics** (`module:physiotherapy` / `module:aesthetics`, same API under `physio-courses` / `aesthetic-courses`):
`GET physio-courses` · `GET|POST patients/{id}/physio-courses` · `GET physio-courses/{id}` · `POST physio-courses/{id}/sessions|bill|cancel` · `POST physio-courses/{id}/sessions/{s}/void`

**Inpatient** (`module:inpatient`): `GET|POST wards` · `PATCH wards/{id}` · `POST wards/{id}/beds` · `PATCH beds/{id}` · `GET admissions` · `GET|POST patients/{id}/admissions` ·
`GET admissions/{id}` · `POST admissions/{id}/transfer|discharge|cancel|notes|bill`

**Patient portal — staff side**: `GET patients/{id}/portal` · `POST patients/{id}/portal/invite` {email} → one-time `token` · `POST patients/{id}/portal/revoke`

**Patient portal — patient app** (`/portal`, user_type=patient, own file only):
`GET overview` · `GET appointments` · `POST appointments/{id}/cancel` · `GET invoices` · `GET invoices/{id}` · `GET payments` ·
`GET lab-results` (completed orders only) · `GET prescriptions` · `POST password`

## Scheduling rules

- A doctor (an active staff member with the `doctor` role) never has two overlapping active appointments,
  and neither does a patient. Back-to-back slots are allowed. Cancelled and no-show appointments free the slot.
- Booking locks the doctor's row in the transaction, so two people booking the same slot at once can't both succeed.
- Status flow: scheduled → confirmed → arrived → in_progress → completed (also cancelled / no_show).
  Cancelling requires a reason. Only scheduled/confirmed appointments can be moved.
- Doctors (`appointments.view` without `.manage`) see only their own appointments and can only move
  their own visit to in_progress or completed.
- Working hours for availability come from `organizations.settings.working_hours` (default 09:00–21:00,
  organization timezone). Times are stored in UTC.

## Billing rules

- Amounts are computed on the server in integer cents. Client totals are ignored. Only users with
  `services.manage` can override a catalog price on an invoice.
- Numbers are sequential per organization and year (`INV-2026-000001`, `RCT-2026-000001`) via a locked
  `document_sequences` row. No gaps from failed requests.
- A payment is allocated to open invoices: the ones chosen (`invoice_ids`) or the oldest first. Any
  remainder becomes patient credit, which is applied automatically to the patient's next invoices.
- Invoices and payments are never deleted. Voiding a payment reopens its invoices. Voiding an invoice
  turns the money already paid on it into patient credit. Every money operation is audited.

## Legacy data (old Firebase app)

`php artisan legacy:import-firebase <org id|slug> <export.json> [--actor=email] [--dry-run]` imports the export produced by
`../tools/firebase-export` (see its README): services, stock (opening balance), patients, invoices with their original dates
and year numbering, payments and debt payments, returned invoices (voided), appointments and expenses. Every source document
is recorded in `legacy_imports`, so a re-run skips what is already in; `--dry-run` runs everything and rolls back.

## Status

Done: platform core, Super Admin API, tenancy, roles, audit log, patients, appointments, billing, dental chart and plans,
finance, reports, inventory, organization settings, doctor commissions, laboratory, insurance, pharmacy, physiotherapy,
aesthetics, inpatient, patient portal, Firebase import. 108 feature tests.

## Reception desk (dental clinics)

Page `/app/reception` (menu "الحجوزات والعلاجات", needs `invoices.create` and the `dental_chart` module).

- `GET /api/v1/reception/catalog` — all active services + products in stock in the current branch.
- `GET /api/v1/reception/notices` — "doctor notices": completed treatment-plan procedures of doctors working in the branch and visits marked completed (last 14 days) that have no valid invoice yet.
- `POST /api/v1/reception/checkout` — closes the visit in ONE transaction: invoice (case rate 35–70 % required, catalog prices only), `services_discount` spread over the service lines only (products keep their price and never pay a doctor share), optional insurance claim (`coverage_percent` + `patient_insurance_id`, needs `insurance.manage`), the patient's payment (`paid` ≤ total − insurance part, needs `payments.create`) and an optional follow-up appointment (`follow_up_at`, clinic time, needs `appointments.manage`). Any failing step rolls everything back.
- Payment method `cheque` was added to receipts.
- Toolbar: add patient, book, view bookings, settle debts, doctors' schedule, clear treatments, doctor notices (the "invoice return" button was left out on purpose).
- The invoice page prints itself when opened with `?print=1`.
- Demo seeder: the clinic's 59-item treatment price list is added to the demo organization's services.

### Treatments and materials kept apart at the desk

- Checkout takes `services_discount` and `products_discount` (each spread over its own lines) and `paid_services` / `paid_products`: one receipt per kind, tagged `payments.applies_to` = `service` | `product` (migration `2026_12_03_000300`, additive).
- Insurance coverage applies to the treatments only. Each kind cannot be overpaid; the total cannot exceed what is left after the patient's earlier credit.
- Commissions: a `product` receipt pays no doctor share; a `service` receipt is spread over the treatment lines only. Untagged receipts keep the old proportional split.
- Financial report adds `services_discounts`, `services_collected`, `products_discounts`, `products_collected` (untagged receipts are split by the lines of the invoices they paid; unallocated credit counts with services).

### Paying at the desk

- The payment method comes first. **Insurance** opens the patient's policy and coverage (on the treatments only), then a second
  row for how the patient pays the rest: cash, card, transfer or cheque. `method` sent to `/reception/checkout` is that method;
  `insurance` itself is refused there.
- The cash box / bank account field shows only for card, transfer and cheque; a cash receipt at the desk carries no account
  (the API drops it).
- Each "paid" field is capped at what is left of that kind after its discount and the insurance part (the API checks it too).

### Invoices are issued at the desk only (dental clinics)

Organizations with the reception desk (`dental_chart` module) have no "new invoice" button on the invoices page: invoices
open, print and take payments there. The appointment, patient file and treatment plan buttons open the desk with
`?patient=&appointment=&procedures=` and the desk loads that visit / those procedures. `/app/invoices/new` redirects to the
desk. Other organization types keep the invoice form. `POST /invoices` stays in the API.

## Doctor commission file and payouts

`GET /commissions/doctors/{id}?year=` (reports.financial, or the doctor himself with commissions.view_own) returns the year
month by month — the invoice's month in clinic time — with each invoice: total, materials (never counted), treatments, case
rate, doctor's share, treatments collected, earned (share of the money collected so far), paid, left to pay, and what waits
for the patient to pay.

`POST /commissions/doctors/{id}/payouts` (expenses.manage + reports.financial) pays a whole month or chosen `invoice_ids`.
It saves one expense in the category «عمولات الأطباء» and one `commission_payouts` row per invoice (month, amount,
expense_id). An invoice added to a month later, or money collected later, is paid later in that same month. Voiding the
expense cancels the payout and the invoices are due again. A doctor row lock stops paying the same invoice twice.

## Detailed reports

`GET /reports/details?type=&from=&to=` (reports.financial) returns table rows and totals for: `invoices`, `lines` (every
treatment / material billed), `payments`, `doctors`, `patients`, `services`, `products` (cost, profit, margin) and
`expenses`. Filters: `doctor_id`, `patient_id`, `status`, `kind`, `method`, `category` (each report uses its own). Period at
most one year; at most 5000 rows. The reports page has a «تقارير تفصيلية» tab with these tables and CSV export.

## Insurance part of an invoice

The part an active insurance claim (draft, submitted, approved) still covers is owed by the insurer, not the patient.
Each invoice returns `balance` (all unpaid), `insurance_due` (claim amount — approved amount once answered — minus the
insurer's valid receipts) and `patient_balance` (`balance − insurance_due`). Lists, the printed invoice, the patient account
(`insurance_due`, `outstanding`, `open_invoices`) and the statement (an "insurance" credit line) use the patient's part.
Patient receipts and credit never pay the insurer's part; a rejected / cancelled claim or a lower approved amount puts the
difference back on the patient.

Claims: `GET /insurance-claims?paid=0|1` (not paid / paid) with `settled` per claim and `totals` (expected, paid,
outstanding) of every matching claim. `POST /insurance-claims/{id}/settle` marks paid in one step (approves — the claimed
amount or `approved_amount` — then records the insurer's receipt); `POST /insurance-claims/{id}/unsettle` (reason) voids
the insurer's receipts, so the insurer owes it again. The claims page prints a statement of the filtered claims; a claim
prints on its own.

## Doctor ↔ reception workflow

**Teeth (Palmer notation).** Work orders use the clinic's notation: quadrant `UR` / `UL` / `LR` / `LL` (the patient's
upper-right, upper-left, lower-right, lower-left) + position from the midline: `1`–`8` for permanent teeth (`UR6` = upper
right first molar), `A`–`E` for primary (milk) teeth (`LLD` = lower left first milk molar). The server accepts only these
codes (`App\Support\Dental\Teeth::palmer()`). The dental chart keeps storing FDI numbers (11–48, 51–85) and only shows them
as Palmer.

**Sessions.** `POST /appointments/{id}/start` (the doctor, or `appointments.manage`) marks a booked patient arrived then
in progress and sets `started_at`; `POST /appointments/{id}/finish` sets `completed` and `finished_at` and notifies the desk.
`GET /reception/board` lists today's waiting / in-session / finished patients of the branch (live timers on the desk).

**Work orders** (`visit_orders`, `visit_order_items`). After a session the doctor sends what he did: services from the
price list on one or more teeth, materials given (with their prices), "what I did", "what I gave" and a note.
`GET /visit-orders/catalog`, `GET|POST /visit-orders`, `GET /visit-orders/{id}`, `POST /visit-orders/{id}/cancel` (reason,
only while `sent`). A doctor writes for himself (from his appointment, or for a patient he treats) and sees his own
orders; the desk (`invoices.create`) sees the branch's. One order per session. Sending notifies the desk; the order shows
in the desk's doctor notices (`type: order`) and imports into the checkout in one click — one invoice line per tooth,
materials by quantity, doctor / patient / date filled in. `POST /reception/checkout` with `visit_order_id` marks it
`billed` with the invoice in the same transaction (an order is billed once). Prices on the order are informative: the
desk bills at the current price list.

**Notifications** (`staff_notifications`, the header bell, polled every 30 s): the doctor is told about bookings,
reschedules and cancellations; the desk (staff with `invoices.create` in the branch) about sent orders and finished
sessions; a doctor about invoices moved to him. Nobody is notified of his own action. `GET /notifications`,
`POST /notifications/{id}/read`, `POST /notifications/read-all` — each user sees only his own.

**Moving an invoice to another doctor.** `POST /invoices/{id}/transfer` (`doctor_id`, optional `commission_rate`, `reason`;
`invoices.create`) on an unpaid / partly paid invoice the patient still owes on. The invoice's doctor changes (it counts in
the new doctor's commission), the move is kept in `invoice_doctor_transfers` (shown on the invoice) and the new doctor is
notified. Refused once a commission payout was made on the invoice.

**«مرضاي».** `GET /my-patients`: every patient the doctor treats (appointments, invoices — moved ones too —, orders,
plans, chart entries, prescriptions, lab orders) with visits, last and next visit.

**Who sees the whole medical file** (`patients.record_sharing`, `patient_record_shares`). The patient's choice: `all`
(default — every treating doctor sees everything, as before), `separate` (each doctor sees only what he recorded: chart,
plans, prescriptions, lab orders), `selected` (the chosen treating doctors see everything, the others their own part).
`medical_records.view_all` always sees everything. Set by the desk on the patient's behalf
(`GET|PUT /patients/{id}/record-sharing`, `patients.update`) or by the patient in his app (`GET|PUT /portal/record-sharing`).

Tests: `tests/Feature/DoctorWorkflowTest.php`.
