import { useState } from 'react';
import { Link } from 'react-router';
import { Download } from 'lucide-react';
import { useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { useOrg } from '../../lib/org';
import { Badge, Button, Card, EmptyState, ErrorState, Field, LoadingBlock, Select, cx } from '../../components/ui';
import { InvoiceStatusBadge, PatientPicker, PaymentStatusBadge } from '../../components/tenant';

const TYPES = ['invoices', 'lines', 'payments', 'doctors', 'patients', 'services', 'products', 'expenses'];
// Which filters each report understands (the API ignores the others).
const FILTERS = {
  invoices: ['doctor', 'patient', 'status'],
  lines: ['doctor', 'patient', 'kind'],
  payments: ['doctor', 'patient', 'method', 'pstatus'],
  doctors: ['doctor'],
  patients: ['doctor', 'patient'],
  services: ['doctor', 'patient'],
  products: ['doctor', 'patient'],
  expenses: ['category', 'pstatus'],
};

/**
 * Column definitions: [key, label, format]. Formats: money, date, num, pct, text, or a function
 * (row, helpers) => node. Money columns get a total in the footer.
 */
function columnsFor(type, { t, can }) {
  const invoiceLink = (r) => (can('invoices.view') && r.invoice_id ? <Link to={`/app/invoices/${r.invoice_id}`} className="num font-medium text-brand-700 hover:underline">{r.number}</Link> : <span className="num">{r.number}</span>);
  const kind = (r) => <Badge tone={r.kind === 'product' ? 'amber' : 'blue'}>{t(r.kind === 'product' ? 'rd_kind_product' : 'rd_kind_service')}</Badge>;
  const rate = (r) => (r.rate != null ? `${Number(r.rate)}%` : '—');
  return {
    invoices: [
      ['number', 'rd_c_number', (r) => (can('invoices.view') ? <Link to={`/app/invoices/${r.id}`} className="num font-medium text-brand-700 hover:underline">{r.number}</Link> : r.number)],
      ['date', 'rd_c_date', 'date'], ['patient', 'rd_c_patient', 'text'], ['file_number', 'rd_c_file', 'num'], ['doctor', 'rd_c_doctor', 'text'],
      ['rate', 'rd_c_rate', rate], ['treatments', 'rd_c_treatments', 'money'], ['products', 'rd_c_products', 'money'], ['discount', 'rd_c_discount', 'money'],
      ['total', 'rd_c_total', 'money'], ['paid', 'rd_c_paid', 'money'], ['insurance_due', 'rd_c_insurance_due', 'money'], ['balance', 'rd_c_balance', 'money'],
      ['status', 'rd_c_status', (r) => <InvoiceStatusBadge status={r.status} />],
    ],
    lines: [
      ['number', 'rd_c_number', invoiceLink], ['date', 'rd_c_date', 'date'], ['patient', 'rd_c_patient', 'text'], ['doctor', 'rd_c_doctor', 'text'],
      ['kind', 'rd_c_kind', kind], ['description', 'rd_c_description', 'text'], ['tooth', 'rd_c_tooth', 'num'], ['quantity', 'rd_c_qty', 'num'],
      ['unit_price', 'rd_c_unit_price', 'money'], ['gross', 'rd_c_gross', 'money'], ['discount', 'rd_c_discount', 'money'], ['total', 'rd_c_total', 'money'], ['rate', 'rd_c_rate', rate],
    ],
    payments: [
      ['number', 'rd_c_number', (r) => <Link to={`/app/payments?open=${r.id}`} className="num font-medium text-brand-700 hover:underline">{r.number}</Link>],
      ['date', 'rd_c_date', 'date'], ['patient', 'rd_c_patient', 'text'], ['file_number', 'rd_c_file', 'num'],
      ['method', 'rd_c_method', (r) => t(`pm_${r.method}`)],
      ['applies_to', 'rd_c_applies_to', (r) => t(r.applies_to === 'product' ? 'rd_applies_product' : r.applies_to === 'service' ? 'rd_applies_service' : 'rd_applies_all')],
      ['account', 'rd_c_account', 'text'], ['invoices', 'rd_c_invoices', 'num'], ['amount', 'rd_c_amount', 'money'],
      ['status', 'rd_c_status', (r) => <PaymentStatusBadge status={r.status} />],
    ],
    doctors: [
      ['doctor', 'rd_c_doctor', 'text'], ['invoice_count', 'rd_c_invoice_count', 'num'], ['patient_count', 'rd_c_patient_count', 'num'],
      ['treatments', 'rd_c_treatments', 'money'], ['treatments_discount', 'rd_c_treatments_discount', 'money'], ['share', 'rd_c_share', 'money'],
      ['products', 'rd_c_products', 'money'], ['total', 'rd_c_total', 'money'], ['paid', 'rd_c_paid', 'money'], ['insurance_due', 'rd_c_insurance_due', 'money'], ['balance', 'rd_c_balance', 'money'],
    ],
    patients: [
      ['patient', 'rd_c_patient', (r) => (can('patients.view') ? <Link to={`/app/patients/${r.patient_id}`} className="font-medium text-brand-700 hover:underline">{r.patient}</Link> : r.patient)],
      ['file_number', 'rd_c_file', 'num'], ['phone', 'rd_c_phone', 'num'], ['invoice_count', 'rd_c_invoice_count', 'num'], ['last_visit', 'rd_c_last_visit', 'date'],
      ['treatments', 'rd_c_treatments', 'money'], ['products', 'rd_c_products', 'money'], ['total', 'rd_c_total', 'money'], ['paid', 'rd_c_paid', 'money'], ['insurance_due', 'rd_c_insurance_due', 'money'], ['balance', 'rd_c_balance', 'money'],
    ],
    services: [
      ['name', 'rd_c_name', 'text'], ['quantity', 'rd_c_qty', 'num'], ['invoice_count', 'rd_c_invoice_count', 'num'], ['patient_count', 'rd_c_patient_count', 'num'],
      ['gross', 'rd_c_gross', 'money'], ['discount', 'rd_c_discount', 'money'], ['total', 'rd_c_total', 'money'],
    ],
    products: [
      ['name', 'rd_c_name', 'text'], ['quantity', 'rd_c_qty', 'num'], ['invoice_count', 'rd_c_invoice_count', 'num'],
      ['gross', 'rd_c_gross', 'money'], ['discount', 'rd_c_discount', 'money'], ['total', 'rd_c_total', 'money'],
      ['cost', 'rd_c_cost', 'money'], ['profit', 'rd_c_profit', 'money'], ['margin', 'rd_c_margin', (r) => (r.margin != null ? `${r.margin}%` : '—')],
    ],
    expenses: [
      ['number', 'rd_c_number', 'num'], ['date', 'rd_c_date', 'date'], ['category', 'rd_c_category', 'text'], ['description', 'rd_c_description', 'text'],
      ['method', 'rd_c_method', (r) => t(`pm_${r.method}`)], ['account', 'rd_c_account', 'text'], ['amount', 'rd_c_amount', 'money'],
      ['status', 'rd_c_status', (r) => <PaymentStatusBadge status={r.status} />],
    ],
  }[type];
}

/** Detailed reports in tables: pick a report, the period comes from the page, filter and export. */
export default function ReportDetails({ range }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { money, day } = useOrg();
  const [type, setType] = useState('invoices');
  const [doctorId, setDoctorId] = useState('');
  const [patient, setPatient] = useState(null);
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');

  const doctors = useResource(can('appointments.view') ? '/doctors' : null);
  const categories = useResource(type === 'expenses' ? '/expense-categories' : null);
  const has = (f) => FILTERS[type].includes(f);
  const res = useResource('/reports/details', {
    type, ...range,
    doctor_id: has('doctor') ? doctorId : null,
    patient_id: has('patient') ? patient?.id : null,
    status: has('status') || has('pstatus') ? status : null,
    kind: has('kind') ? kind : null,
    method: has('method') ? method : null,
    category: has('category') ? category : null,
  });
  const r = res.data?.data;
  const cols = columnsFor(type, { t, can });

  const pickType = (v) => {
    setType(v);
    setStatus('');
  };

  const plain = (row, [key, , fmt]) => {
    const v = row[key];
    if (fmt === 'money') return money(v);
    if (fmt === 'date') return v ? day(v) : '—';
    if (fmt === 'pct') return v != null ? `${v}%` : '—';
    if (typeof fmt === 'function') return fmt(row);
    return v ?? '—';
  };
  const text = (row, [key, , fmt]) => {
    const v = row[key];
    if (key === 'method') return t(`pm_${v}`);
    if (key === 'kind') return t(v === 'product' ? 'rd_kind_product' : 'rd_kind_service');
    if (key === 'status') return t(type === 'invoices' ? `is_${v}` : `ps_${v}`);
    if (key === 'applies_to') return t(v === 'product' ? 'rd_applies_product' : v === 'service' ? 'rd_applies_service' : 'rd_applies_all');
    if (fmt === 'date' && v) return v;
    return v ?? '';
  };

  const exportCsv = () => {
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      [t(`rd_t_${type}`), r.period.from, r.period.to],
      cols.map((c) => t(c[1])),
      ...r.rows.map((row) => cols.map((c) => text(row, c))),
      cols.map((c, i) => (i === 0 ? t('rd_total_row') : c[2] === 'money' ? r.totals[c[0]] ?? '' : '')),
    ];
    const blob = new Blob(['﻿', lines.map((l) => l.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${type}_${r.period.from}_${r.period.to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Card bodyClassName="p-0">
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-4 print:hidden">
        <Field label={t('rd_type')}>
          <Select className="h-9 w-56" value={type} onChange={(e) => pickType(e.target.value)}>
            {TYPES.map((x) => <option key={x} value={x}>{t(`rd_t_${x}`)}</option>)}
          </Select>
        </Field>
        {has('doctor') && (
          <Field label={t('rd_c_doctor')}>
            <Select className="h-9 w-48" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">{t('rd_all_doctors')}</option>
              {(doctors.data?.data || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
        )}
        {has('patient') && (
          <Field label={t('rd_c_patient')} className="w-64">
            <PatientPicker value={patient} onChange={setPatient} />
          </Field>
        )}
        {has('status') && (
          <Field label={t('rd_c_status')}>
            <Select className="h-9 w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('rd_all')}</option>
              {['unpaid', 'partial', 'paid', 'void'].map((s) => <option key={s} value={s}>{t(`is_${s}`)}</option>)}
            </Select>
          </Field>
        )}
        {has('pstatus') && (
          <Field label={t('rd_c_status')}>
            <Select className="h-9 w-32" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('rd_all')}</option>
              {['valid', 'void'].map((s) => <option key={s} value={s}>{t(`ps_${s}`)}</option>)}
            </Select>
          </Field>
        )}
        {has('kind') && (
          <Field label={t('rd_kind')}>
            <Select className="h-9 w-32" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">{t('rd_all')}</option>
              <option value="service">{t('rd_kind_service')}</option>
              <option value="product">{t('rd_kind_product')}</option>
            </Select>
          </Field>
        )}
        {has('method') && (
          <Field label={t('rd_c_method')}>
            <Select className="h-9 w-36" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">{t('rd_all')}</option>
              {['cash', 'card', 'bank_transfer', 'cheque', 'insurance', 'other'].map((m) => <option key={m} value={m}>{t(`pm_${m}`)}</option>)}
            </Select>
          </Field>
        )}
        {has('category') && (
          <Field label={t('rd_category')}>
            <Select className="h-9 w-40" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t('rd_all')}</option>
              {(categories.data?.data || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
        )}
        <Button variant="secondary" icon={Download} className="ms-auto" disabled={!r?.rows?.length} onClick={exportCsv}>{t('export_csv')}</Button>
      </div>

      {res.error ? <ErrorState error={res.error} onRetry={res.reload} /> : !r || r.type !== type ? <LoadingBlock /> : !r.rows.length ? <EmptyState title={t('no_data_period')} hint="" /> : (
        <div className={cx(res.loading && 'opacity-60 transition-opacity')}>
          <p className="px-4 pt-3 text-xs text-slate-500">
            <b className="text-slate-700">{t(`rd_t_${type}`)}</b> · <span className="num">{t('rd_rows', { n: r.totals.count })}</span>
            {r.truncated && <span className="ms-2 text-amber-700">{t('rd_truncated')}</span>}
          </p>
          <div className="scroll-thin max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                  {cols.map((c) => <th key={c[0]} className={cx('whitespace-nowrap px-3 py-2.5', c[2] === 'money' || c[2] === 'num' ? 'text-end' : 'text-start')}>{t(c[1])}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {r.rows.map((row, i) => (
                  <tr key={i} className={cx('hover:bg-slate-50/60', row.status === 'void' && 'text-slate-400 line-through decoration-slate-300')}>
                    {cols.map((c) => (
                      <td key={c[0]} className={cx('whitespace-nowrap px-3 py-2', c[2] === 'money' || c[2] === 'num' ? 'num text-end' : 'text-slate-700', c[2] === 'date' && 'num')}>{plain(row, c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0">
                <tr className="border-t-2 border-slate-200 bg-slate-100 font-semibold text-slate-900">
                  {cols.map((c, i) => (
                    <td key={c[0]} className={cx('whitespace-nowrap px-3 py-2.5', c[2] === 'money' || c[2] === 'num' ? 'num text-end' : '')}>
                      {i === 0 ? t('rd_total_row') : c[2] === 'money' && r.totals[c[0]] != null ? money(r.totals[c[0]]) : c[0] === 'quantity' && r.totals.quantity ? r.totals.quantity : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
