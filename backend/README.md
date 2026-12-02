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
variables. No password is hard-coded anywhere.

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

**Auth**: `POST auth/login` {email, password, device_name} → Bearer token · `POST auth/logout` · `GET me`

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

## Status

Done: platform core, Super Admin API, tenancy, roles, audit log, patients registry, appointments with
conflict prevention, billing (invoices, partial payments, debts, credit, voids, statements). 54 feature tests.
Next: visits and clinical records (with access logging), doctor working hours/leave, expenses and bank accounts, inventory, insurance, the Firestore → MySQL
migration command, the React rewrite (Tailwind, RTL/LTR) and the specialty modules.
