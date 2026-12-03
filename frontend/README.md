# Frontend — Super Admin panel + clinic app (React)

Vite + React 19 + Tailwind CSS v4 + Recharts. Arabic/English with RTL/LTR. Talks only to the Laravel API in `../backend`.

## Run locally

```bash
# 1) API (from ../backend): composer install, php artisan migrate --seed, then
php artisan serve --host=127.0.0.1 --port=8000

# 2) UI (from this folder)
npm install
npm run dev        # http://localhost:5173 — /api is proxied to 127.0.0.1:8000
```

`.claude/launch.json` at the repo root has the same two servers as `api` and `web`.

**Super admin login:** the account comes from `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` in `backend/.env` (seeded by `php artisan db:seed`). The values in the local `.env` are for development only. Set your own before any shared or production deploy.

**Demo accounts (local only):** `DEMO_ACCOUNTS=true php artisan db:seed --class=DemoAccountsSeeder` (from `../backend`) creates the organization "عيادة تجريبية" with one user per role (`demo.owner@example.test`, `demo.manager@…`, `demo.doctor@…`, `demo.nurse@…`, `demo.reception@…`, `demo.accountant@…`, `demo.inventory@…`, `demo.employee@…`) and three platform users (`demo.platform-admin@…`, `demo.platform-support@…`, `demo.platform-finance@…`). The password is `DEMO_ACCOUNTS_PASSWORD`, or the default in `database/seeders/DemoAccountsSeeder.php`. The seeder refuses to run outside a local or testing environment.

## Build

```bash
npm run build      # outputs dist/
```

In production, serve `dist/` and route `/api` to the Laravel app (same origin), or set `VITE_API_URL` (e.g. `https://api.example.com`) at build time.

## Structure

| Path | What |
|---|---|
| `src/lib/api.js` | fetch wrapper, `ApiError` (422 field errors), token store, 401 handler |
| `src/lib/auth.jsx` | session, `can(permission)` — hides UI only, the API enforces it |
| `src/lib/i18n.jsx` | ar/en dictionaries, `t`, date/number/money formatting, sets `dir` |
| `src/lib/hooks.js` | `useList` (search/filter/sort/page kept in the URL), `useResource`, `useForm` |
| `src/components/ui.jsx` | shared UI kit: buttons, fields, modal, toast/confirm, table, pagination |
| `src/lib/org.js` | `useOrg()`: dates, times and money in the organization's timezone and currency |
| `src/components/AppShell.jsx` | shared layout: sidebar (permission-filtered), mobile drawer, language toggle |
| `src/components/PlatformLayout.jsx` / `TenantLayout.jsx` | the two areas; the tenant one blocks a suspended or expired organization and warns 7 days before expiry |
| `src/components/charts.jsx` | KPI tile, trend and category charts (Recharts) |
| `src/pages/platform/*` | dashboard, organizations (list/wizard/detail), plans, subscriptions, payments, coupons, users, support, audit log, catalog |
| `src/pages/app/*` | clinic app: home, appointments (day view, status flow), patients (file, account, statement), invoices, payments/receipts, services, staff, roles, branches, support |
| `src/components/dental.jsx` | odontogram (FDI numbering, 5 surfaces, permanent/primary), legend, surface picker, plan badges |
| `src/pages/app/PatientDental.jsx`, `TreatmentPlan.jsx`, `PlanItemForm.jsx` | dental chart tab, treatment plans tab, plan page (accept, mark done, cancel, bill) |
| `src/pages/app/Expenses.jsx`, `CashAccounts.jsx` | numbered expenses (voided, never deleted); cash boxes and bank accounts with computed balances, deposit/withdrawal/transfer, account statement |
| `src/pages/app/Reports.jsx` | financial report for a period (clinic days): KPIs, daily charts, by method/category/doctor/service, debt aging, CSV export, print |
| `src/pages/app/Inventory.jsx`, `Suppliers.jsx` | stock items (quantity changes only through movements: purchase, usage, count, return, waste), movement history, low-stock filter; suppliers |
| `src/pages/app/Settings.jsx`, `Commissions.jsx` | organization settings (logo, invoice footer, working hours); doctor commission report |
| `src/pages/app/Lab.jsx` | lab test catalog, orders, results entry and release, amendments with history, patient lab tab, billing |
| `src/pages/app/Insurance.jsx` | insurers, patient policies, claims (submit, respond, insurer payment, cancel) |
| `src/pages/app/Pharmacy.jsx` | prescriptions (stocked medicine or free text), dispensing from stock with optional billing |
| `src/pages/app/Therapy.jsx` | physiotherapy and aesthetic courses: sessions (pain scale / product and units), void, package billing |
| `src/pages/app/Inpatient.jsx` | bed board by ward, admissions, transfer, nursing notes and vitals, discharge, stay billing by days per ward |
| `src/pages/app/PatientPortal.jsx` | staff card on the patient file: portal invite (one-time link), state, revoke |
| `src/pages/portal/*` | **patient app**: home (balance, upcoming), appointments (cancel), invoices + receipts, released lab results, prescriptions, password; `Activate.jsx` = public activation page |

Each account type gets its own area (`/platform`, `/app` or `/portal` for patients), and every page is a lazy chunk. Inside `/app`, each route also checks the permission the API requires.

## Rules kept in this code

- Only the auth token is stored in the browser (sessionStorage, or localStorage with "remember me"). No business data lives in localStorage.
- Patient medical data is never shown to platform staff; the organization page shows counts only.
- Every button calls a real endpoint; nothing is mocked.
- Logical CSS properties (`ms-`, `pe-`, `text-start`) so layouts flip correctly in RTL.

## Times

The API stores UTC. The clinic app always shows and enters times in the **organization's timezone**, not the browser's. Date filters (`from`/`to`) are whole days in that timezone. Times use a 24-hour clock.

## Bidi (Arabic + numbers)

`.num` isolates numbers as LTR. On block elements (`td`, `dd`, `p`, `div`) `index.css` keeps the page's RTL alignment, so
`text-start`/`text-end` mean the same thing as in the rest of the page. Mixed Latin fragments (drug doses, units) use `<bdi>`.
