import { useNavigate, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import { useList } from '../../lib/hooks';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { patientName, useOrg } from '../../lib/org';
import { Button, Card, DataTable, PageHeader, Pagination, SearchInput, Select } from '../../components/ui';
import PatientFormModal from './PatientForm';

export default function Patients() {
  const { t } = useI18n();
  const { can } = useAuth();
  const { date } = useOrg();
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const list = useList('/patients', { sort: '-created_at' });
  const creating = sp.get('new') === '1';
  const closeNew = () => setSp((p) => { const n = new URLSearchParams(p); n.delete('new'); return n; }, { replace: true });

  const age = (dob) => {
    if (!dob) return '—';
    const d = new Date(dob);
    const now = new Date();
    let a = now.getFullYear() - d.getFullYear();
    if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) a -= 1;
    return a;
  };

  const columns = [
    { key: 'file_number', label: t('pf_file_number'), sortable: true, render: (p) => <span className="num font-medium text-slate-700">{p.file_number}</span> },
    { key: 'first_name', label: t('name'), sortable: true, render: (p) => <span className="font-medium text-slate-900">{patientName(p)}</span> },
    { key: 'phone', label: t('pf_phone'), render: (p) => <span className="num text-slate-600">{p.phone || '—'}</span> },
    { key: 'gender', label: t('pf_gender'), render: (p) => (p.gender ? t(`gender_${p.gender}`) : '—') },
    { key: 'age', label: t('age'), render: (p) => <span className="num">{age(p.date_of_birth)}</span> },
    { key: 'branch', label: t('branch'), render: (p) => p.branch?.name || '—' },
    { key: 'created_at', label: t('registered_at'), sortable: true, render: (p) => <span className="num text-slate-500">{date(p.created_at)}</span> },
  ];

  return (
    <>
      <PageHeader title={t('tnav_patients')} actions={can('patients.create') && <Button icon={Plus} onClick={() => setSp({ new: '1' })}>{t('patient_new')}</Button>} />
      <Card>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row">
          <SearchInput className="sm:w-80" placeholder={t('patient_search')} value={list.params.search} onChange={(v) => list.setParam('search', v)} />
          <Select className="sm:w-40" value={list.params['filter.gender'] || ''} onChange={(e) => list.setParam('filter.gender', e.target.value)}>
            <option value="">{t('pf_gender')}: {t('all')}</option>
            <option value="male">{t('gender_male')}</option>
            <option value="female">{t('gender_female')}</option>
          </Select>
        </div>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.params.sort} onSort={(s) => list.setParam('sort', s)} onRowClick={(p) => navigate(`/app/patients/${p.id}`)} />
        <Pagination meta={list.meta} onPage={(p) => list.setParam('page', p)} />
      </Card>
      <PatientFormModal open={creating} onClose={closeNew} onSaved={(p) => navigate(`/app/patients/${p.id}`)} />
    </>
  );
}
