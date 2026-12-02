import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { useAuth } from './lib/auth';
import { useI18n } from './lib/i18n';
import { Button, LoadingBlock } from './components/ui';
import Login from './pages/Login';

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
};
const A = {
  Home: lazy(() => import('./pages/app/Home')),
  Appointments: lazy(() => import('./pages/app/Appointments')),
  Patients: lazy(() => import('./pages/app/Patients')),
  PatientDetail: lazy(() => import('./pages/app/PatientDetail')),
  Invoices: lazy(() => import('./pages/app/Invoices')),
  InvoiceCreate: lazy(() => import('./pages/app/InvoiceCreate')),
  InvoiceDetail: lazy(() => import('./pages/app/InvoiceDetail')),
  TreatmentPlan: lazy(() => import('./pages/app/TreatmentPlan')),
  Payments: lazy(() => import('./pages/app/Payments')),
  Services: lazy(() => import('./pages/app/Services')),
  Staff: lazy(() => import('./pages/app/Staff')),
  Roles: lazy(() => import('./pages/app/Roles')),
  Branches: lazy(() => import('./pages/app/Branches')),
  Support: lazy(() => import('./pages/app/Support')),
};

/** Sends each account type to its own area. The API enforces the same split (user.type middleware). */
function RequireAccount({ type, children }) {
  const { status, context } = useAuth();
  if (status === 'loading') return <LoadingBlock />;
  if (status !== 'ready') return <Navigate to="/login" replace />;
  const actual = context?.account_type;
  if (actual === type) return children;
  if (actual === 'platform') return <Navigate to="/platform" replace />;
  if (actual === 'staff') return <Navigate to="/app" replace />;
  return <NoAppYet />;
}

/** Patient accounts exist in the API, but their app (mobile) is a later phase. */
function NoAppYet() {
  const { logout } = useAuth();
  const { t } = useI18n();
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="text-slate-700">{t('patient_app_soon')}</p>
        <Button variant="secondary" className="mt-5" onClick={logout}>{t('logout')}</Button>
      </div>
    </div>
  );
}

/** Pages the user's role cannot open show a clear message (the API would answer 403 anyway). */
function Can({ perm, children }) {
  const { can } = useAuth();
  const { t } = useI18n();
  if (can(perm)) return children;
  return <p className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500">{t('error_forbidden')}</p>;
}

export default function App() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route path="/app" element={<RequireAccount type="staff"><TenantLayout /></RequireAccount>}>
          <Route index element={<A.Home />} />
          <Route path="appointments" element={<Can perm="appointments.view"><A.Appointments /></Can>} />
          <Route path="patients" element={<Can perm="patients.view"><A.Patients /></Can>} />
          <Route path="patients/:id" element={<Can perm="patients.view"><A.PatientDetail /></Can>} />
          <Route path="invoices" element={<Can perm="invoices.view"><A.Invoices /></Can>} />
          <Route path="invoices/new" element={<Can perm="invoices.create"><A.InvoiceCreate /></Can>} />
          <Route path="invoices/:id" element={<Can perm="invoices.view"><A.InvoiceDetail /></Can>} />
          <Route path="treatment-plans/:id" element={<Can perm="dental_chart.view"><A.TreatmentPlan /></Can>} />
          <Route path="payments" element={<Can perm="invoices.view"><A.Payments /></Can>} />
          <Route path="services" element={<Can perm="services.manage"><A.Services /></Can>} />
          <Route path="staff" element={<Can perm="staff.view"><A.Staff /></Can>} />
          <Route path="roles" element={<Can perm="roles.manage"><A.Roles /></Can>} />
          <Route path="branches" element={<Can perm="branches.manage"><A.Branches /></Can>} />
          <Route path="support" element={<Can perm="support.create"><A.Support /></Can>} />
          <Route path="*" element={<Navigate to="/app" replace />} />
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
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}
