import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Archive, ArrowRight, Banknote, CalendarPlus, ClipboardPen, FilePlus2, Pencil, Printer } from 'lucide-react';
import { api, openFile } from '../../lib/api';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth, useDeskBilling } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Badge, Button, Card, DataTable, DefinitionList, ErrorState, Field, Input, LoadingBlock, PageHeader, Tabs, useToast } from '../../components/ui';
import { AppointmentStatusBadge, InvoiceStatusBadge, PaymentStatusBadge } from '../../components/tenant';
import PatientFormModal from './PatientForm';
import AppointmentFormModal from './AppointmentForm';
import PaymentFormModal from './PaymentForm';
import { ChartTab, PlansTab } from './PatientDental';
import { PatientLabTab } from './Lab';
import { PatientInsuranceTab } from './Insurance';
import { PatientPrescriptionsTab } from './Pharmacy';
import { PatientTherapyTab } from './Therapy';
import { PatientAdmissionsTab } from './Inpatient';
import PatientPortalCard from './PatientPortal';
import RecordSharingCard from '../../components/RecordSharing';
import { AccessLogCard, AllergyBanner, EmergencyContact, MedicalCard } from '../../components/PatientSafety';
import { PatientFilesTab } from './PatientFiles';
import { PatientConsentsTab } from './PatientConsents';

export default function PatientDetail() {
  const { id } = useParams();
  const { t } = useI18n();
  const { can, context } = useAuth();
  const desk = useDeskBilling();
  const toast = useToast();
  const navigate = useNavigate();
  const { date } = useOrg();
  const patient = useResource(`/patients/${id}`);
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'info';
  const setTab = (v) => setSp(v === 'info' ? {} : { tab: v }, { replace: true });
  const dental = context?.modules?.includes('dental_chart') && can('dental_chart.view');
  const rx = context?.modules?.includes('pharmacy') && (can('prescriptions.write') || can('pharmacy.manage'));
  const mod = (m, perm) => context?.modules?.includes(m) && can(perm);
  const physio = mod('physiotherapy', 'physio.manage');
  const aesthetic = mod('aesthetics', 'aesthetics.manage');
  const inpatient = mod('inpatient', 'inpatient.view');
  const insured = context?.modules?.includes('insurance');
  const lab = context?.modules?.includes('laboratory') && (can('lab.view') || can('lab.manage'));
  const [modal, setModal] = useState(null); // 'edit' | 'book' | 'pay'
  const [version, setVersion] = useState(0); // bumps child lists after an action
  const canMoney = can('invoices.view');

  if (patient.loading && !patient.data) return <LoadingBlock />;
  if (patient.error) return <ErrorState error={patient.error} onRetry={patient.reload} />;
  const p = patient.data.data;

  const archive = async () => {
    if (!(await toast.confirm(t('patient_archive_confirm'), { danger: true, confirmLabel: t('patient_archive') }))) return;
    try {
      await api.delete(`/patients/${p.id}`);
      toast.success(t('patient_archived'));
      navigate('/app/patients');
    } catch (e) {
      toast.apiError(e);
    }
  };
  const done = () => { setModal(null); setVersion((x) => x + 1); };

  return (
    <>
      <PageHeader
        back={<Link to="/app/patients" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('tnav_patients')}</Link>}
        title={patientName(p)}
        subtitle={<span className="num">{p.file_number}{p.phone ? ` · ${p.phone}` : ''}</span>}
        actions={
          <>
            {can('medical_records.write') && <Button size="sm" variant="secondary" icon={ClipboardPen} onClick={() => navigate(`/app/visit-orders/new?patient=${p.id}`)}>{t('wf_new_order')}</Button>}
            {can('appointments.manage') && <Button size="sm" icon={CalendarPlus} onClick={() => setModal('book')}>{t('appt_book')}</Button>}
            {can('invoices.create') && <Button size="sm" variant="secondary" icon={FilePlus2} onClick={() => navigate(`/app/${desk ? 'reception' : 'invoices/new'}?patient=${p.id}`)}>{t('invoice_new')}</Button>}
            {can('payments.create') && <Button size="sm" variant="secondary" icon={Banknote} onClick={() => setModal('pay')}>{t('payment_new')}</Button>}
            {can('patients.update') && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setModal('edit')}>{t('edit')}</Button>}
            {can('patients.delete') && <Button size="sm" variant="danger-ghost" icon={Archive} onClick={archive} title={t('patient_archive')} aria-label={t('patient_archive')} />}
          </>
        }
      />

      <AllergyBanner allergies={p.allergies} />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'info', label: t('tab_info') },
          dental && { value: 'chart', label: t('tab_chart') },
          dental && { value: 'plans', label: t('tab_plans') },
          can('attachments.view') && { value: 'files', label: t('tab_files') },
          can('consents.manage') && { value: 'consents', label: t('tab_consents') },
          insured && { value: 'insurance', label: t('tab_insurance') },
          rx && { value: 'prescriptions', label: t('tab_prescriptions') },
          inpatient && { value: 'admissions', label: t('tab_admissions') },
          physio && { value: 'physio', label: t('tnav_physio') },
          aesthetic && { value: 'aesthetic', label: t('tnav_aesthetics') },
          lab && { value: 'lab', label: t('tab_lab') },
          can('appointments.view') && { value: 'appointments', label: t('tnav_appointments') },
          canMoney && { value: 'account', label: t('tab_account') },
        ].filter(Boolean)}
      />

      {tab === 'info' && (
        <>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2" title={t('tab_info')}>
            <DefinitionList
              items={[
                [t('pf_gender'), p.gender ? t(`gender_${p.gender}`) : null],
                [t('pf_date_of_birth'), p.date_of_birth ? <span className="num">{date(p.date_of_birth)}</span> : null],
                [t('pf_blood_type'), p.blood_type ? <span className="num">{p.blood_type}</span> : null],
                [t('pf_national_id'), p.national_id ? <span className="num">{p.national_id}</span> : null],
                [t('pf_email'), p.email ? <span className="num">{p.email}</span> : null],
                [t('branch'), p.branch?.name],
                [t('pf_address'), p.address],
                [t('registered_at'), <span className="num">{date(p.created_at)}</span>],
              ]}
            />
            {p.notes && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">{t('pf_notes')}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{p.notes}</p>
              </div>
            )}
          </Card>
          <div className="space-y-5">
            <MedicalCard patient={p} />
            <EmergencyContact patient={p} />
            {canMoney && <AccountSummary patientId={p.id} version={version} />}
            <PatientPortalCard patient={p} />
            {can('audit.view') && <AccessLogCard patientId={p.id} />}
          </div>
        </div>
        <div className="mt-5"><RecordSharingCard path={`/patients/${p.id}/record-sharing`} canEdit={can('patients.update')} /></div>
        </>
      )}
      {tab === 'chart' && dental && <ChartTab patient={p} />}
      {tab === 'plans' && dental && <PlansTab patient={p} />}
      {tab === 'files' && can('attachments.view') && <PatientFilesTab patient={p} />}
      {tab === 'consents' && can('consents.manage') && <PatientConsentsTab patient={p} />}
      {tab === 'insurance' && insured && <PatientInsuranceTab patient={p} />}
      {tab === 'prescriptions' && rx && <PatientPrescriptionsTab patient={p} />}
      {tab === 'admissions' && inpatient && <PatientAdmissionsTab patient={p} />}
      {tab === 'physio' && physio && <PatientTherapyTab kind="physio" patient={p} />}
      {tab === 'aesthetic' && aesthetic && <PatientTherapyTab kind="aesthetic" patient={p} />}
      {tab === 'lab' && lab && <PatientLabTab patient={p} />}
      {tab === 'appointments' && <PatientAppointments patientId={p.id} version={version} />}
      {tab === 'account' && <PatientAccount patient={p} version={version} onPay={() => setModal('pay')} />}

      <PatientFormModal open={modal === 'edit'} patient={p} onClose={() => setModal(null)} onSaved={() => { setModal(null); patient.reload(); }} />
      <AppointmentFormModal open={modal === 'book'} patient={p} onClose={() => setModal(null)} onSaved={done} />
      <PaymentFormModal open={modal === 'pay'} patient={p} onClose={() => setModal(null)} onSaved={done} />
    </>
  );
}

function AccountSummary({ patientId, version }) {
  const { t } = useI18n();
  const { money } = useOrg();
  const acc = useResource(`/patients/${patientId}/account`, { _v: version });
  const a = acc.data?.data;
  return (
    <Card title={t('tab_account')}>
      {acc.error ? <ErrorState error={acc.error} onRetry={acc.reload} /> : !a ? <LoadingBlock /> : (
        <dl className="space-y-3 text-sm">
          <Row label={t('acc_invoiced')} value={money(a.total_invoiced)} />
          <Row label={t('acc_paid')} value={money(a.total_paid)} />
          {Number(a.insurance_due) > 0 && <Row label={t('inv_insurance_part')} value={money(a.insurance_due)} />}
          <Row label={t('acc_outstanding')} value={money(a.outstanding)} strong tone={Number(a.outstanding) > 0 ? 'text-rose-700' : 'text-slate-900'} />
          {Number(a.available_credit) > 0 && <Row label={t('acc_credit')} value={money(a.available_credit)} tone="text-emerald-700" />}
        </dl>
      )}
    </Card>
  );
}

function Row({ label, value, strong, tone = 'text-slate-900' }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className={`num ${strong ? 'text-base font-bold' : 'font-medium'} ${tone}`}>{value}</dd>
    </div>
  );
}

function PatientAppointments({ patientId, version }) {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const list = useResource('/appointments', { filter: { patient_id: patientId }, sort: '-starts_at', per_page: 50, _v: version });
  return (
    <Card bodyClassName="pt-2">
      <DataTable
        rows={list.data?.data}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        columns={[
          { key: 'starts_at', label: t('date'), render: (a) => <span className="num">{dateTime(a.starts_at)}</span> },
          { key: 'doctor', label: t('doctor'), render: (a) => a.doctor?.name },
          { key: 'service', label: t('service'), render: (a) => a.service?.name || '—' },
          { key: 'status', label: t('status'), render: (a) => <AppointmentStatusBadge status={a.status} /> },
          { key: 'notes', label: t('notes'), className: 'max-w-xs', render: (a) => <span className="block truncate text-slate-500">{a.cancellation_reason || a.notes || '—'}</span> },
        ]}
      />
    </Card>
  );
}

function PatientAccount({ patient, version, onPay }) {
  const { t } = useI18n();
  const { money, date } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [range, setRange] = useState({ from: '', to: '' });
  const invoices = useResource('/invoices', { filter: { patient_id: patient.id }, per_page: 100, _v: version });
  const payments = useResource('/payments', { filter: { patient_id: patient.id }, per_page: 100, _v: version });
  const statement = useResource(`/patients/${patient.id}/statement`, { ...range, _v: version });
  const st = statement.data?.data;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={t('tnav_invoices')} bodyClassName="pt-2">
          <DataTable
            rows={invoices.data?.data}
            loading={invoices.loading}
            error={invoices.error}
            onRowClick={(i) => navigate(`/app/invoices/${i.id}`)}
            columns={[
              { key: 'number', label: t('number'), render: (i) => <span className="num whitespace-nowrap font-medium">{i.number}</span> },
              { key: 'issued_at', label: t('date'), render: (i) => <span className="num">{date(i.issued_at)}</span> },
              { key: 'total', label: t('total'), render: (i) => <span className="num">{money(i.total)}</span> },
              { key: 'status', label: t('status'), render: (i) => <InvoiceStatusBadge status={i.status} /> },
            ]}
          />
        </Card>
        <Card title={t('tnav_payments')} bodyClassName="pt-2">
          <DataTable
            rows={payments.data?.data}
            loading={payments.loading}
            error={payments.error}
            onRowClick={(x) => navigate(`/app/payments?open=${x.id}`)}
            columns={[
              { key: 'number', label: t('number'), render: (x) => <span className="num whitespace-nowrap font-medium">{x.number}</span> },
              { key: 'paid_at', label: t('date'), render: (x) => <span className="num">{date(x.paid_at)}</span> },
              { key: 'amount', label: t('amount'), render: (x) => <span className="num">{money(x.amount)}</span> },
              { key: 'status', label: t('status'), render: (x) => <PaymentStatusBadge status={x.status} /> },
            ]}
          />
        </Card>
      </div>

      <Card
        title={t('statement')}
        actions={
          <div className="flex flex-wrap items-end gap-2 print:hidden">
            <Field label={t('from')}><Input type="date" dir="ltr" className="h-8 w-36" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
            <Field label={t('to')}><Input type="date" dir="ltr" className="h-8 w-36" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            <Button size="sm" variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
            <Button size="sm" variant="secondary" onClick={() => openFile(`/patients/${patient.id}/statement/pdf`, range).catch(toast.apiError)}>{t('pdf')}</Button>
            <Button size="sm" variant="secondary" icon={Banknote} onClick={onPay}>{t('payment_new')}</Button>
          </div>
        }
        bodyClassName="p-0"
      >
        {statement.error ? <ErrorState error={statement.error} onRetry={statement.reload} /> : !st ? <LoadingBlock /> : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="px-5 py-2.5 text-start">{t('date')}</th>
                  <th className="px-3 py-2.5 text-start">{t('document')}</th>
                  <th className="px-3 py-2.5 text-end">{t('debit')}</th>
                  <th className="px-3 py-2.5 text-end">{t('credit')}</th>
                  <th className="px-5 py-2.5 text-end">{t('balance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50/40 text-slate-600">
                  <td className="px-5 py-2" colSpan={4}>{t('opening_balance')}</td>
                  <td className="num px-5 py-2 text-end font-medium">{money(st.opening_balance)}</td>
                </tr>
                {st.entries.map((e) => (
                  <tr key={`${e.type}-${e.id}`}>
                    <td className="num px-5 py-2">{date(e.date)}</td>
                    <td className="px-3 py-2">
                      <Badge tone={e.type === 'invoice' ? 'blue' : e.type === 'insurance' ? 'violet' : 'green'}>{t(e.type === 'invoice' ? 'doc_invoice' : e.type === 'insurance' ? 'stmt_insurance' : 'doc_payment')}</Badge>{' '}
                      <span className="num text-slate-600">{e.number}</span>
                    </td>
                    <td className="num px-3 py-2 text-end">{Number(e.debit) ? money(e.debit) : ''}</td>
                    <td className="num px-3 py-2 text-end">{Number(e.credit) ? money(e.credit) : ''}</td>
                    <td className="num px-5 py-2 text-end font-medium">{money(e.balance)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="px-5 py-2.5" colSpan={4}>{t('closing_balance')}</td>
                  <td className="num px-5 py-2.5 text-end">{money(st.closing_balance)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
