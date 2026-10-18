import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../lib/store';
import { useScoped, scopeLabel } from '../lib/selectors';
import { bucketOf, type Bucket } from '../lib/accreditation';
import { DemoBadge, Empty, PageHeader, StatusBadge } from '../components/ui';
import type { ValidityStatus } from '../lib/types';

const STATUS_COLOR: Record<ValidityStatus, string> = { active: '#16a34a', expiring: '#d97706', expired: '#dc2626', incomplete: '#64748b' };
const BUCKETS: Bucket[] = ['expired', 'd0_90', 'd91_180', 'd181_365', 'd365_plus', 'incomplete'];

function Kpi({ label, value, hint, testId }: { label: string; value: string | number; hint?: string; testId: string }) {
  return (
    <div className="card" data-testid={testId}>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-600">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export default function Dashboard() {
  const { t } = useTranslation();
  const { user, data, today, isDemo } = useStore();
  const s = useScoped();
  if (!user) return null;
  const isDosen = user.role === 'dosen';
  const showImport = user.role === 'admin' || user.role === 'pimpinan';

  const activeStudents = s.students.filter((x) => x.status === 'active').length;
  const count = (v: ValidityStatus) => s.accreditations.filter((a) => a.validity === v).length;
  const lastImport = data.importJobs[0];

  const byFaculty = s.faculties.map((f) => ({
    name: f.name,
    value: s.students.filter((st) => st.status === 'active' && s.progMap.get(st.program_id)?.faculty_id === f.id).length,
  }));
  const statusData = (['active', 'expiring', 'expired', 'incomplete'] as ValidityStatus[]).map((k) => ({ key: k, name: t(`status.${k}`), value: count(k) }));
  const bucketData = BUCKETS.map((b) => ({ name: t(`dash.b_${b}`), value: s.accreditations.filter((a) => bucketOf(a.end_date, today) === b).length }));
  const nearest = s.accreditations.filter((a) => a.validity === 'expiring' || a.validity === 'expired').slice(0, 5);

  return (
    <div>
      <PageHeader title={t('nav.dashboard')}><DemoBadge /></PageHeader>
      <p className="mb-1 text-sm text-slate-600">{t('dash.scope', { scope: scopeLabel(s.scope, s.facMap, s.progMap, t('dash.scopeAll')) })}</p>
      <p className="mb-4 text-xs text-slate-500">{t('dash.today', { date: today })}{isDemo && ` · ${t('app.demoNote')}`}</p>
      {isDosen && <p className="mb-4 rounded border border-blue-200 bg-blue-50 p-2 text-sm text-blue-900">{t('dash.dosenNote')}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!isDosen && <Kpi testId="kpi-students" label={t('dash.students')} value={activeStudents} />}
        {!isDosen && <Kpi testId="kpi-lecturers" label={t('dash.lecturers')} value={s.lecturers.length} />}
        {!isDosen && <Kpi testId="kpi-faculties" label={t('dash.faculties')} value={s.faculties.length} />}
        {!isDosen && <Kpi testId="kpi-programs" label={t('dash.programs')} value={s.programs.length} />}
        <Kpi testId="kpi-expiring" label={t('dash.expSoon')} value={count('expiring')} />
        <Kpi testId="kpi-expired" label={t('dash.expired')} value={count('expired')} />
        <Kpi testId="kpi-incomplete" label={t('dash.incomplete')} value={count('incomplete')} />
        {showImport && <Kpi testId="kpi-import" label={t('dash.lastImport')} value={lastImport ? new Date(lastImport.created_at).toLocaleString() : t('dash.noImport')} hint={lastImport ? `${lastImport.file_name} · ${lastImport.status}` : undefined} />}
      </div>

      <div className="card mt-3">
        <h2 className="mb-2 text-sm font-semibold">{t('dash.accStatus')}</h2>
        <div className="flex flex-wrap gap-2">
          {(['active', 'expiring', 'expired', 'incomplete'] as ValidityStatus[]).map((k) => <span key={k} className="inline-flex items-center gap-2"><StatusBadge status={k} /><strong>{count(k)}</strong></span>)}
        </div>
      </div>

      {s.accreditations.length === 0 ? <div className="card mt-3"><Empty /></div> : (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {!isDosen && (
            <div className="card">
              <h2 className="mb-2 text-sm font-semibold">{t('dash.studentsByFaculty')}</h2>
              <div className="h-64" role="img" aria-label={t('dash.studentsByFaculty')}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byFaculty} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip />
                    <Bar dataKey="value" fill="#2563eb"><LabelList dataKey="value" position="top" /></Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
          <div className="card">
            <h2 className="mb-2 text-sm font-semibold">{t('dash.statusDist')}</h2>
            <div className="h-64" role="img" aria-label={t('dash.statusDist')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusData} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip />
                  <Bar dataKey="value">{statusData.map((d) => <Cell key={d.key} fill={STATUS_COLOR[d.key]} />)}<LabelList dataKey="value" position="top" /></Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card lg:col-span-2">
            <h2 className="mb-2 text-sm font-semibold">{t('dash.timeBuckets')}</h2>
            <div className="h-64" role="img" aria-label={t('dash.timeBuckets')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bucketData} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip />
                  <Bar dataKey="value" fill="#2563eb"><LabelList dataKey="value" position="top" /></Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {nearest.length > 0 && (
        <div className="card mt-3">
          <h2 className="mb-2 text-sm font-semibold">{t('dash.warnings')}</h2>
          <ul className="divide-y text-sm">
            {nearest.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{a.program_name} <span className="text-slate-500">· {a.end_date}</span></span>
                <span className="flex items-center gap-2"><StatusBadge status={a.validity} /><span>{a.days !== null && (a.days < 0 ? t('acc.daysOver', { count: -a.days }) : t('acc.daysFmt', { count: a.days }))}</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
