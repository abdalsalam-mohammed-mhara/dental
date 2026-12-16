import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router';
import { ArrowRight, CalendarDays, ChevronLeft, FileText, FlaskConical, Home, KeyRound, Languages, LogOut, Phone, Pill, Printer } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useForm, useResource } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { patientName, useOrg } from '../../lib/org';
import { Badge, Button, Card, DefinitionList, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, cx, useToast } from '../../components/ui';
import { AppointmentStatusBadge, InvoiceStatusBadge, OrgFooter, OrgLetterhead } from '../../components/tenant';
import RecordSharingCard from '../../components/RecordSharing';

/**
 * The patient app. Every endpoint behind it (/portal/*) is pinned server-side to the signed-in
 * patient's own file; this UI only decides what to show.
 */
export default function PortalLayout() {
  const { user, context, logout } = useAuth();
  const { t, toggle } = useI18n();
  const { org } = useOrg();
  const location = useLocation();
  const mods = context?.modules || [];
  const nav = [
    { to: '/portal', end: true, icon: Home, label: t('pt_home') },
    { to: '/portal/appointments', icon: CalendarDays, label: t('pt_appointments') },
    { to: '/portal/invoices', icon: FileText, label: t('pt_invoices') },
    mods.includes('laboratory') && { to: '/portal/results', icon: FlaskConical, label: t('pt_results') },
    mods.includes('pharmacy') && { to: '/portal/prescriptions', icon: Pill, label: t('pt_prescriptions') },
    { to: '/portal/account', icon: KeyRound, label: t('pt_account') },
  ].filter(Boolean);

  return (
    <div className="min-h-full bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-brand-100 bg-white/95 shadow-sm backdrop-blur print:hidden">
        <div className="h-1.5 bg-brand-gradient" />
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          {org?.logo_url
            ? <img src={org.logo_url} alt="" className="h-10 w-10 rounded-lg object-contain" />
            : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-gradient font-bold text-white shadow-md shadow-brand-500/30">{org?.name?.[0]}</div>}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{org?.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.name}</p>
          </div>
          <button onClick={toggle} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={t('language')} title={t('language')}><Languages className="h-5 w-5" /></button>
          <Button variant="ghost" size="sm" icon={LogOut} onClick={logout}><span className="hidden sm:inline">{t('logout')}</span></Button>
        </div>
        <nav className="scroll-thin mx-auto flex max-w-4xl gap-1 overflow-x-auto px-2">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => cx('group flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm transition-colors', isActive ? 'border-brand-500 font-medium text-brand-700' : 'border-transparent text-slate-500 hover:border-brand-200 hover:text-brand-700')}>
              <n.icon className="h-4 w-4 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />{n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6"><div key={location.pathname} className="animate-page"><Outlet /></div></main>
    </div>
  );
}

function Loader({ res, children }) {
  if (res.loading && !res.data) return <LoadingBlock />;
  if (res.error) return <Card><ErrorState error={res.error} onRetry={res.reload} /></Card>;
  return children(res.data.data);
}

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cx('mt-1 text-xl font-bold', tone === 'due' ? 'text-rose-600' : 'text-slate-900')}><span className="num">{value}</span></p>
    </div>
  );
}

function AppointmentItem({ a, onCancel }) {
  const { t } = useI18n();
  const { dayLabel, time, ymd } = useOrg();
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-brand-50 text-brand-700">
        <CalendarDays className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-900">{dayLabel(ymd(a.starts_at))} · <span className="num">{time(a.starts_at)}</span></p>
        <p className="truncate text-sm text-slate-500">{[a.doctor, a.service, a.branch].filter(Boolean).join(' · ')}</p>
      </div>
      <AppointmentStatusBadge status={a.status} />
      {onCancel && a.can_cancel && <Button size="sm" variant="danger-ghost" onClick={() => onCancel(a)}>{t('pt_cancel')}</Button>}
    </li>
  );
}

export function PortalHome() {
  const { t } = useI18n();
  const { money } = useOrg();
  const res = useResource('/portal/overview');
  return (
    <Loader res={res}>
      {(d) => (
        <div className="space-y-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{t('pt_hello', { name: d.patient.first_name })}</h1>
            <p className="text-sm text-slate-500">{t('pt_file')}: <span className="num">{d.patient.file_number}</span></p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label={t('pt_outstanding')} value={money(d.balance.outstanding)} tone={Number(d.balance.outstanding) > 0 ? 'due' : null} />
            <Stat label={t('pt_total_paid')} value={money(d.balance.total_paid)} />
            {Number(d.balance.available_credit) > 0 && <Stat label={t('pt_credit')} value={money(d.balance.available_credit)} />}
          </div>
          <Card title={t('pt_upcoming')} actions={<Link to="/portal/appointments" className="inline-flex items-center text-sm text-brand-700 hover:underline">{t('pt_appointments')}<ChevronLeft className="h-4 w-4 ltr:rotate-180" /></Link>}>
            {d.upcoming.length
              ? <ul className="-my-3 divide-y divide-slate-100">{d.upcoming.map((a) => <AppointmentItem key={a.id} a={a} />)}</ul>
              : <p className="text-sm text-slate-500">{t('pt_no_upcoming')}</p>}
          </Card>
          {d.patient.branch?.phone && (
            <a href={`tel:${d.patient.branch.phone}`} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm hover:border-brand-300">
              <Phone className="h-4 w-4 text-brand-600" />{t('pt_contact')}: <span className="num font-medium">{d.patient.branch.phone}</span>
            </a>
          )}
        </div>
      )}
    </Loader>
  );
}

export function PortalAppointments() {
  const { t } = useI18n();
  const toast = useToast();
  const res = useResource('/portal/appointments');
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const cancel = async () => {
    setBusy(true);
    try {
      await api.post(`/portal/appointments/${target.id}/cancel`, { reason: reason || null });
      toast.success(t('pt_cancelled'));
      setTarget(null);
      res.reload();
    } catch (e) {
      toast.apiError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 className="mb-4 text-xl font-bold text-slate-900">{t('pt_appointments')}</h1>
      <Loader res={res}>
        {(list) => (
          <Card>
            {list.length
              ? <ul className="-my-3 divide-y divide-slate-100">{list.map((a) => <AppointmentItem key={a.id} a={a} onCancel={(x) => { setReason(''); setTarget(x); }} />)}</ul>
              : <EmptyState title={t('pt_no_appointments')} hint="" />}
          </Card>
        )}
      </Loader>
      <Modal open={!!target} onClose={() => setTarget(null)} title={t('pt_cancel')} size="sm"
        footer={<><Button variant="secondary" onClick={() => setTarget(null)}>{t('close')}</Button><Button variant="danger" loading={busy} onClick={cancel}>{t('pt_cancel')}</Button></>}>
        <p className="mb-3 text-sm text-slate-600">{t('pt_cancel_confirm')}</p>
        <Field label={t('pt_cancel_reason')}><Input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </>
  );
}

export function PortalInvoices() {
  const { t } = useI18n();
  const { money, date } = useOrg();
  const invoices = useResource('/portal/invoices');
  const payments = useResource('/portal/payments');
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-slate-900">{t('pt_invoices')}</h1>
      <Loader res={invoices}>
        {(list) => (
          <Card>
            {list.length ? (
              <ul className="-my-3 divide-y divide-slate-100">
                {list.map((i) => (
                  <li key={i.id}>
                    <Link to={`/portal/invoices/${i.id}`} className="flex flex-wrap items-center gap-3 py-3 hover:bg-slate-50/60">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900"><span className="num">{i.number}</span></p>
                        <p className="text-sm text-slate-500"><span className="num">{date(i.issued_at)}</span>{i.doctor ? ` · ${i.doctor}` : ''}</p>
                      </div>
                      <div className="text-end">
                        <p className="font-semibold"><span className="num">{money(i.total)}</span></p>
                        {Number(i.balance) > 0 && <p className="text-xs text-rose-600">{t('pt_balance_due')}: <span className="num">{money(i.balance)}</span></p>}
                      </div>
                      <InvoiceStatusBadge status={i.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title={t('pt_no_invoices')} hint="" />}
          </Card>
        )}
      </Loader>
      <Loader res={payments}>
        {(list) => list.length > 0 && (
          <Card title={t('pt_receipts')}>
            <ul className="-my-3 divide-y divide-slate-100">
              {list.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3 text-sm">
                  <span className="num flex-1 font-medium text-slate-800">{p.number}</span>
                  <span className="num text-slate-500">{date(p.paid_at)}</span>
                  <span className="text-slate-500">{t(`pm_${p.method}`)}</span>
                  <span className="num font-semibold">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Loader>
    </div>
  );
}

export function PortalInvoice() {
  const { id } = useParams();
  const { t } = useI18n();
  const { user } = useAuth();
  const { money, date, org } = useOrg();
  const res = useResource(`/portal/invoices/${id}`);
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link to="/portal/invoices" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{t('pt_invoices')}</Link>
        <Button size="sm" variant="secondary" icon={Printer} onClick={() => window.print()}>{t('print')}</Button>
      </div>
      <Loader res={res}>
        {(i) => (
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <OrgLetterhead org={org} />
              <div className="text-sm">
                <p className="text-lg font-bold text-slate-900"><span className="num">{i.number}</span></p>
                <p className="text-slate-500"><span className="num">{date(i.issued_at)}</span></p>
                <p className="mt-1 text-slate-700">{user?.name}</p>
                {i.doctor && <p className="text-slate-500">{t('doctor')}: {i.doctor}</p>}
                <div className="mt-1"><InvoiceStatusBadge status={i.status} /></div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="mt-3 w-full text-sm">
                <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 text-start">{t('description')}</th><th className="py-2 text-end">{t('qty')}</th><th className="py-2 text-end">{t('unit_price')}</th><th className="py-2 text-end">{t('total')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {i.items.map((x, k) => (
                    <tr key={k}>
                      <td className="py-2 pe-3">{x.description}{x.tooth_number && <span className="text-slate-500"> · <span className="num">#{x.tooth_number}</span></span>}</td>
                      <td className="py-2 pe-3 text-end"><span className="num">{Number(x.quantity)}</span></td>
                      <td className="py-2 pe-3 text-end"><span className="num whitespace-nowrap">{money(x.unit_price)}</span></td>
                      <td className="py-2 text-end"><span className="num whitespace-nowrap">{money(x.total)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="ms-auto mt-4 max-w-xs space-y-1.5 text-sm">
              {[[t('subtotal'), i.subtotal], Number(i.discount) > 0 && [t('discount'), i.discount], Number(i.tax) > 0 && [t('tax'), i.tax], [t('total'), i.total, true], [t('paid'), i.paid_amount], [t('pt_balance_due'), i.balance, Number(i.balance) > 0 ? 'due' : true]]
                .filter(Boolean).map(([k, v, strong]) => (
                  <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className={cx(strong && 'font-semibold', strong === 'due' && 'text-rose-600')}><span className="num">{money(v)}</span></dd></div>
                ))}
            </dl>
            {i.payments.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="mb-2 text-sm font-medium text-slate-700">{t('pt_payments')}</p>
                <ul className="space-y-1 text-sm">
                  {i.payments.map((p) => (
                    <li key={p.number} className="flex flex-wrap gap-3 text-slate-600"><span className="num">{p.number}</span><span className="num">{date(p.paid_at)}</span><span>{t(`pm_${p.method}`)}</span><span className="num ms-auto font-medium text-slate-800">{money(p.amount)}</span></li>
                  ))}
                </ul>
              </div>
            )}
            <OrgFooter org={org} />
          </Card>
        )}
      </Loader>
    </>
  );
}

const FLAG_TONES = { normal: 'green', low: 'amber', high: 'amber', abnormal: 'amber', critical: 'red' };

export function PortalResults() {
  const { t } = useI18n();
  const { dateTime } = useOrg();
  const res = useResource('/portal/lab-results');
  return (
    <>
      <h1 className="mb-4 text-xl font-bold text-slate-900">{t('pt_results')}</h1>
      <Loader res={res}>
        {(list) => list.length ? (
          <div className="space-y-4">
            {list.map((o) => (
              <Card key={o.id} title={<span className="num">{o.number}</span>} actions={<span className="text-xs text-slate-500">{t('pt_released_at')}: <span className="num">{dateTime(o.completed_at)}</span></span>}>
                {o.doctor && <p className="mb-2 text-sm text-slate-500">{t('doctor')}: {o.doctor}</p>}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-slate-200 text-xs text-slate-500"><th className="py-2 text-start">{t('lab_test')}</th><th className="py-2 text-start">{t('pt_result')}</th><th className="py-2 text-start">{t('pt_reference')}</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {o.items.map((x, k) => (
                        <tr key={k} className="align-top">
                          <td className="py-2 pe-3 font-medium text-slate-800">{x.name}</td>
                          <td className="py-2 pe-3">
                            <span className="num whitespace-nowrap"><span className="font-semibold">{x.result_value ?? '—'}</span>{x.unit && <span className="text-slate-500"> {x.unit}</span>}</span>
                            {x.result_flag && <Badge tone={FLAG_TONES[x.result_flag]} className="ms-2">{t(`lab_flag_${x.result_flag}`)}</Badge>}
                            {x.result_notes && <p className="mt-0.5 text-xs text-slate-500">{x.result_notes}</p>}
                          </td>
                          <td className="whitespace-nowrap py-2 text-slate-500"><span className="num">{x.reference_range || '—'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        ) : <Card><EmptyState title={t('pt_no_results')} hint="" /></Card>}
      </Loader>
    </>
  );
}

export function PortalPrescriptions() {
  const { t } = useI18n();
  const { date } = useOrg();
  const res = useResource('/portal/prescriptions');
  return (
    <>
      <h1 className="mb-4 text-xl font-bold text-slate-900">{t('pt_prescriptions')}</h1>
      <Loader res={res}>
        {(list) => list.length ? (
          <div className="space-y-4">
            {list.map((p) => (
              <Card key={p.id} title={<span className="num">{p.number}</span>} actions={<span className="text-xs text-slate-500"><span className="num">{date(p.date)}</span>{p.doctor ? ` · ${p.doctor}` : ''}</span>}>
                <ul className="-my-2 divide-y divide-slate-100">
                  {p.items.map((x, k) => (
                    <li key={k} className="flex gap-3 py-2.5">
                      <Pill className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                      <div className="min-w-0 text-sm">
                        <p className="font-medium text-slate-900">{x.drug_name}</p>
                        <p className="text-slate-600">{[x.dose, x.frequency, x.duration, x.route].filter(Boolean).map((part, n) => <span key={n}>{n > 0 && ' · '}<bdi>{part}</bdi></span>)}</p>
                        {x.instructions && <p className="mt-0.5 text-slate-500">{x.instructions}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        ) : <Card><EmptyState title={t('pt_no_prescriptions')} hint="" /></Card>}
      </Loader>
    </>
  );
}

export function PortalAccount() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { date } = useOrg();
  const toast = useToast();
  const res = useResource('/portal/overview');
  const form = useForm({ current_password: '', password: '', password_confirmation: '' });
  const v = form.values;

  const save = async (e) => {
    e.preventDefault();
    try {
      await form.submit((vals) => api.post('/portal/password', vals));
      toast.success(t('pt_password_changed'));
      form.reset();
    } catch (err) {
      if (err?.status !== 422) toast.apiError(err);
    }
  };

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-slate-900">{t('pt_account')}</h1>
      <Loader res={res}>
        {(d) => (
          <Card title={t('pt_profile')}>
            <DefinitionList items={[
              [t('name'), patientName(d.patient)],
              [t('pt_file'), <span key="f" className="num">{d.patient.file_number}</span>],
              [t('email'), <span key="e" className="num">{user?.email}</span>],
              [t('pf_phone'), d.patient.phone ? <span key="p" className="num">{d.patient.phone}</span> : null],
              [t('pf_date_of_birth'), d.patient.date_of_birth ? <span key="d" className="num">{date(d.patient.date_of_birth)}</span> : null],
              [t('pf_blood_type'), d.patient.blood_type ? <span key="b" className="num">{d.patient.blood_type}</span> : null],
            ]} />
          </Card>
        )}
      </Loader>
      <RecordSharingCard path="/portal/record-sharing" patientView />
      <Card title={t('pt_change_password')}>
        <form onSubmit={save} className="grid max-w-sm gap-4">
          <Field label={t('pt_current_password')} error={form.errors.current_password}><Input type="password" autoComplete="current-password" value={v.current_password} onChange={(e) => form.set('current_password', e.target.value)} required /></Field>
          <Field label={t('pt_new_password')} error={form.errors.password} hint={t('pt_password_hint')}><Input type="password" autoComplete="new-password" minLength={8} value={v.password} onChange={(e) => form.set('password', e.target.value)} required /></Field>
          <Field label={t('pt_confirm_password')}><Input type="password" autoComplete="new-password" minLength={8} value={v.password_confirmation} onChange={(e) => form.set('password_confirmation', e.target.value)} required /></Field>
          <div><Button type="submit" loading={form.submitting}>{t('save')}</Button></div>
        </form>
      </Card>
    </div>
  );
}
