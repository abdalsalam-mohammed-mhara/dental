import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth, useDeskBilling } from './lib/auth';
import { useI18n } from './lib/i18n';
import { ErrorState, LoadingBlock } from './components/ui';
import Login from './pages/Login';

const Account = lazy(() => import('./pages/Account'));
const ForgotPassword = lazy(() => import('./pages/PasswordReset').then((m) => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/PasswordReset').then((m) => ({ default: m.ResetPassword })));

// Each area is split into its own chunks: clinic staff never download the platform panel.
const PlatformLayout = lazy(() => import('./components/PlatformLayout'));
const TenantLayout = lazy(() => import('./components/TenantLayout'));
const P = {
  Dashboard: lazy(() => import('./pages/platform/Dashboard')),
  Organizations: lazy(() => import('./pages/platform/Organizations')),
  OrganizationCreate: lazy(() => import('./pages/platform/OrganizationCreate')),
  OrganizationDetail: lazy(() => import('./pages/platform/OrganizationDetail')),
  Plans: lazy(() => import('./pages/platform/Plans')),
  Subscriptions: lazy(() => import('./pages/platform/Subscriptions')),
  Payments: lazy(() => import('./pages/platform/Payments')),
  Coupons: lazy(() => import('./pages/platform/Coupons')),
  Users: lazy(() => import('./pages/platform/Users')),
  Support: lazy(() => import('./pages/platform/Support')),
  AuditLog: lazy(() => import('./pages/platform/AuditLog')),
  Catalog: lazy(() => import('./pages/platform/Catalog')),
  System: lazy(() => import('./pages/platform/System')),
};
// The patient app: its own small chunk.
const PT = {
  Layout: lazy(() => import('./pages/portal/Portal')),
  Home: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalHome }))),
  Appointments: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalAppointments }))),
  Invoices: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalInvoices }))),
  Invoice: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalInvoice }))),
  Results: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalResults }))),
  Prescriptions: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalPrescriptions }))),
  Account: lazy(() => import('./pages/portal/Portal').then((m) => ({ default: m.PortalAccount }))),
  Activate: lazy(() => import('./pages/portal/Activate')),
};
const A = {
  Home: lazy(() => import('./pages/app/Home')),
  Audit: lazy(() => import('./pages/app/Audit')),
  Waitlist: lazy(() => import('./pages/app/Waitlist')),
  Appointments: lazy(() => import('./pages/app/Appointments')),
  MyDay: lazy(() => import('./pages/app/MyDay')),
  SessionSheet: lazy(() => import('./pages/app/SessionSheet')),
  MyPatients: lazy(() => import('./pages/app/MyPatients')),
  Patients: lazy(() => import('./pages/app/Patients')),
  PatientDetail: lazy(() => import('./pages/app/PatientDetail')),
  Invoices: lazy(() => import('./pages/app/Invoices')),
  InvoiceCreate: lazy(() => import('./pages/app/InvoiceCreate')),
  Reception: lazy(() => import('./pages/app/Reception')),
  InvoiceDetail: lazy(() => import('./pages/app/InvoiceDetail')),
  TreatmentPlan: lazy(() => import('./pages/app/TreatmentPlan')),
  Payments: lazy(() => import('./pages/app/Payments')),
  Services: lazy(() => import('./pages/app/Services')),
  Staff: lazy(() => import('./pages/app/Staff')),
  Roles: lazy(() => import('./pages/app/Roles')),
  Branches: lazy(() => import('./pages/app/Branches')),
  Support: lazy(() => import('./pages/app/Support')),
  Expenses: lazy(() => import('./pages/app/Expenses')),
  CashAccounts: lazy(() => import('./pages/app/CashAccounts')),
  AccountStatement: lazy(() => import('./pages/app/CashAccounts').then((m) => ({ default: m.AccountStatement }))),
  Reports: lazy(() => import('./pages/app/Reports')),
  Inventory: lazy(() => import('./pages/app/Inventory')),
  Suppliers: lazy(() => import('./pages/app/Suppliers')),
  Commissions: lazy(() => import('./pages/app/Commissions')),
  Settings: lazy(() => import('./pages/app/Settings')),
  Insurance: lazy(() => import('./pages/app/Insurance')),
  InsuranceClaim: lazy(() => import('./pages/app/Insurance').then((m) => ({ default: m.ClaimPage }))),
  InsuranceCompanies: lazy(() => import('./pages/app/Insurance').then((m) => ({ default: m.InsuranceCompanies }))),
  Pharmacy: lazy(() => import('./pages/app/Pharmacy')),
  Prescription: lazy(() => import('./pages/app/Pharmacy').then((m) => ({ default: m.PrescriptionPage }))),
  Physio: lazy(() => import('./pages/app/Therapy').then((m) => ({ default: m.PhysioCourses }))),
  PhysioCourse: lazy(() => import('./pages/app/Therapy').then((m) => ({ default: m.PhysioCoursePage }))),
  Aesthetics: lazy(() => import('./pages/app/Therapy').then((m) => ({ default: m.AestheticCourses }))),
  AestheticCourse: lazy(() => import('./pages/app/Therapy').then((m) => ({ default: m.AestheticCoursePage }))),
  Inpatient: lazy(() => import('./pages/app/Inpatient')),
  Admission: lazy(() => import('./pages/app/Inpatient').then((m) => ({ default: m.AdmissionPage }))),
  Lab: lazy(() => import('./pages/app/Lab')),
  LabOrder: lazy(() => import('./pages/app/Lab').then((m) => ({ default: m.LabOrderPage }))),
  LabTests: lazy(() => import('./pages/app/Lab').then((m) => ({ default: m.LabTests }))),
};

/** Sends each account type to its own area. The API enforces the same split (user.type middleware). */
function RequireAccount({ type, children }) {
  const { status, context, error, reload } = useAuth();
  if (status === 'loading') return <LoadingBlock />;
  if (status === 'error') return <ErrorState error={error} onRetry={reload} />;
  if (status !== 'ready') return <Navigate to="/login" replace />;
  const actual = context?.account_type;
  if (actual === type) return children;
  if (actual === 'platform') return <Navigate to="/platform" replace />;
  if (actual === 'staff') return <Navigate to="/app" replace />;
  if (actual === 'patient') return <Navigate to="/portal" replace />;
  return <Navigate to="/login" replace />;
}

/** Pages the user's role cannot open show a clear message (the API would answer 403 anyway). */
function Can({ perm, children }) {
  const { can } = useAuth();
  const { t } = useI18n();
  // perm may be a list: any one of them is enough.
  if ([].concat(perm).some(can)) return children;
  return <p className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500">{t('error_forbidden')}</p>;
}

export default function App() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route path="/app" element={<RequireAccount type="staff"><TenantLayout /></RequireAccount>}>
          <Route index element={<A.Home />} />
          <Route path="reception" element={<Can perm="invoices.create"><A.Reception /></Can>} />
          <Route path="appointments" element={<Can perm="appointments.view"><A.Appointments /></Can>} />
          <Route path="waitlist" element={<Can perm="appointments.manage"><A.Waitlist /></Can>} />
          <Route path="audit" element={<Can perm="audit.view"><A.Audit /></Can>} />
          <Route path="account" element={<Account />} />
          <Route path="my-day" element={<Can perm="medical_records.write"><A.MyDay /></Can>} />
          <Route path="visit-orders/new" element={<Can perm="medical_records.write"><A.SessionSheet /></Can>} />
          <Route path="my-patients" element={<Can perm="medical_records.view_own"><A.MyPatients /></Can>} />
          <Route path="patients" element={<Can perm="patients.view"><A.Patients /></Can>} />
          <Route path="patients/:id" element={<Can perm="patients.view"><A.PatientDetail /></Can>} />
          <Route path="invoices" element={<Can perm="invoices.view"><A.Invoices /></Can>} />
          <Route path="invoices/new" element={<Can perm="invoices.create"><NewInvoice /></Can>} />
          <Route path="invoices/:id" element={<Can perm="invoices.view"><A.InvoiceDetail /></Can>} />
          <Route path="treatment-plans/:id" element={<Can perm="dental_chart.view"><A.TreatmentPlan /></Can>} />
          <Route path="payments" element={<Can perm="invoices.view"><A.Payments /></Can>} />
          <Route path="services" element={<Can perm="services.manage"><A.Services /></Can>} />
          <Route path="expenses" element={<Can perm="expenses.manage"><A.Expenses /></Can>} />
          <Route path="accounts" element={<Can perm="bank_accounts.manage"><A.CashAccounts /></Can>} />
          <Route path="accounts/:id" element={<Can perm="bank_accounts.manage"><A.AccountStatement /></Can>} />
          <Route path="reports" element={<Can perm="reports.financial"><A.Reports /></Can>} />
          <Route path="inventory" element={<Can perm="inventory.view"><A.Inventory /></Can>} />
          <Route path="suppliers" element={<Can perm="suppliers.manage"><A.Suppliers /></Can>} />
          <Route path="commissions" element={<Can perm={['reports.financial', 'commissions.view_own']}><A.Commissions /></Can>} />
          <Route path="insurance" element={<Can perm="insurance.manage"><A.Insurance /></Can>} />
          <Route path="insurance/companies" element={<Can perm="insurance.manage"><A.InsuranceCompanies /></Can>} />
          <Route path="insurance/claims/:id" element={<Can perm="insurance.manage"><A.InsuranceClaim /></Can>} />
          <Route path="pharmacy" element={<Can perm={['pharmacy.manage', 'prescriptions.write']}><A.Pharmacy /></Can>} />
          <Route path="pharmacy/:id" element={<Can perm={['pharmacy.manage', 'prescriptions.write']}><A.Prescription /></Can>} />
          <Route path="physio" element={<Can perm={'physio.manage'}><A.Physio /></Can>} />
          <Route path="physio/:id" element={<Can perm={'physio.manage'}><A.PhysioCourse /></Can>} />
          <Route path="aesthetics" element={<Can perm={'aesthetics.manage'}><A.Aesthetics /></Can>} />
          <Route path="aesthetics/:id" element={<Can perm={'aesthetics.manage'}><A.AestheticCourse /></Can>} />
          <Route path="inpatient" element={<Can perm={'inpatient.view'}><A.Inpatient /></Can>} />
          <Route path="inpatient/admissions/:id" element={<Can perm={'inpatient.view'}><A.Admission /></Can>} />
          <Route path="lab" element={<Can perm={['lab.view', 'lab.manage']}><A.Lab /></Can>} />
          <Route path="lab/tests" element={<Can perm="lab.manage"><A.LabTests /></Can>} />
          <Route path="lab/:id" element={<Can perm={['lab.view', 'lab.manage']}><A.LabOrder /></Can>} />
          <Route path="settings" element={<Can perm="settings.manage"><A.Settings /></Can>} />
          <Route path="staff" element={<Can perm="staff.view"><A.Staff /></Can>} />
          <Route path="roles" element={<Can perm="roles.manage"><A.Roles /></Can>} />
          <Route path="branches" element={<Can perm="branches.manage"><A.Branches /></Can>} />
          <Route path="support" element={<Can perm="support.create"><A.Support /></Can>} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Route>

        <Route path="/portal/activate" element={<PT.Activate />} />
        <Route path="/portal" element={<RequireAccount type="patient"><PT.Layout /></RequireAccount>}>
          <Route index element={<PT.Home />} />
          <Route path="appointments" element={<PT.Appointments />} />
          <Route path="invoices" element={<PT.Invoices />} />
          <Route path="invoices/:id" element={<PT.Invoice />} />
          <Route path="results" element={<PT.Results />} />
          <Route path="prescriptions" element={<PT.Prescriptions />} />
          <Route path="account" element={<PT.Account />} />
          <Route path="*" element={<Navigate to="/portal" replace />} />
        </Route>

        <Route path="/platform" element={<RequireAccount type="platform"><PlatformLayout /></RequireAccount>}>
          <Route index element={<P.Dashboard />} />
          <Route path="organizations" element={<P.Organizations />} />
          <Route path="organizations/new" element={<P.OrganizationCreate />} />
          <Route path="organizations/:id" element={<P.OrganizationDetail />} />
          <Route path="catalog" element={<P.Catalog />} />
          <Route path="plans" element={<P.Plans />} />
          <Route path="subscriptions" element={<P.Subscriptions />} />
          <Route path="payments" element={<P.Payments />} />
          <Route path="coupons" element={<P.Coupons />} />
          <Route path="users" element={<P.Users />} />
          <Route path="support" element={<P.Support />} />
          <Route path="audit" element={<P.AuditLog />} />
          <Route path="system" element={<P.System />} />
          <Route path="account" element={<Account />} />
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}

/** Dental clinics bill at the reception desk only; other organizations keep the invoice form. */
function NewInvoice() {
  const desk = useDeskBilling();
  const { search } = useLocation();
  return desk ? <Navigate to={`/app/reception${search}`} replace /> : <A.InvoiceCreate />;
}
