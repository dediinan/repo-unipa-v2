import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { KEY_FIELD, useStore } from '../lib/store';
import { useScoped } from '../lib/selectors';
import { can } from '../lib/permissions';
import { DATASETS } from '../lib/importer';
import type { DatasetKey } from '../lib/types';
import { BarCard, CAT_ALT, ChartGrid, DonutCard, categorize, countBy } from '../components/charts';
import { ConfirmDialog, DataTable, Dialog, Field, PageHeader, SelectField, useToast } from '../components/ui';

type Tab = 'faculties' | 'programs' | 'students' | 'lecturers';
type Row = Record<string, string>;

export default function Academic() {
  const { t } = useTranslation();
  const { user, upsertRecord } = useStore();
  const s = useScoped();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('programs');
  const [facFilter, setFacFilter] = useState('');
  const [progFilter, setProgFilter] = useState('');
  const [form, setForm] = useState<{ mode: 'add' | 'edit'; values: Row; orig?: string } | null>(null);
  const [errs, setErrs] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);
  const canEdit = !!user && can(user.role, 'editAcademic');

  const facCode = (id: string) => s.facMap.get(id)?.name ?? '';
  const keyOf = KEY_FIELD[tab];
  const rows: Row[] = (() => {
    const list = (() => {
    switch (tab) {
      case 'faculties': return s.faculties.map((f) => ({ code: f.code, name: f.name }));
      case 'programs': return s.programs.filter((p) => !facFilter || p.faculty_id === facFilter).map((p) => ({ code: p.code, name: p.name, faculty_code: s.facMap.get(p.faculty_id)?.code ?? '', faculty: facCode(p.faculty_id), level: p.level }));
      case 'students': return s.students.filter((x) => !progFilter || x.program_id === progFilter).map((x) => ({ nim: x.nim, name: x.name, program_code: s.progMap.get(x.program_id)?.code ?? '', program: s.progMap.get(x.program_id)?.name ?? '', status: x.status, entry_year: x.entry_year ? String(x.entry_year) : '' }));
      case 'lecturers': return s.lecturers.filter((x) => !progFilter || x.program_id === progFilter).map((x) => ({ nidn: x.nidn, name: x.name, program_code: s.progMap.get(x.program_id)?.code ?? '', program: s.progMap.get(x.program_id)?.name ?? '' }));
    }
    })();
    // urut kode kecil → besar (alami: 2 sebelum 10, PS-2 sebelum PS-10)
    const kv = (r: object) => String((r as Record<string, unknown>)[keyOf] ?? '');
    return [...list].sort((a, b) => kv(a).localeCompare(kv(b), undefined, { numeric: true, sensitivity: 'base' }));
  })();

  const ch = {
    facProg: categorize(countBy(s.programs, (p) => facCode(p.faculty_id)), t('charts.other')),
    facStud: categorize(countBy(s.students, (x) => facCode(s.progMap.get(x.program_id)?.faculty_id ?? '')), t('charts.other')),
    facLec: categorize(countBy(s.lecturers, (x) => facCode(s.progMap.get(x.program_id)?.faculty_id ?? '')), t('charts.other')),
    level: categorize(countBy(rows, (r) => r.level), t('charts.other'), 6, CAT_ALT),
    stStatus: [{ name: t('acad.active'), value: rows.filter((r) => r.status === 'active').length, color: '#16a34a' }, { name: t('acad.inactive'), value: rows.filter((r) => r.status !== 'active').length, color: '#64748b' }],
    stProg: categorize(countBy(rows, (r) => r.program), t('charts.other')),
    stYear: countBy(rows.filter((r) => r.entry_year), (r) => r.entry_year).sort((a, b) => a.name.localeCompare(b.name)),
    lecProg: categorize(countBy(rows, (r) => r.program), t('charts.other')),
  };
  const cols = DATASETS[tab as DatasetKey].columns;
  const L: Record<string, string> = { code: t('acad.code'), name: t('acad.name'), faculty_code: t('acad.faculty'), level: t('acad.level'), nim: t('acad.nim'), nidn: t('acad.nidn'), program_code: t('acad.program'), status: t('acad.status'), entry_year: t('acad.year') };
  const display: Record<Tab, string[]> = { faculties: ['code', 'name'], programs: ['code', 'name', 'faculty', 'level'], students: ['nim', 'name', 'program', 'status', 'entry_year'], lecturers: ['nidn', 'name', 'program'] };
  const columns: ColumnDef<Row, unknown>[] = [
    ...display[tab].map((k) => ({ id: k, header: k === 'faculty' ? t('acad.faculty') : k === 'program' ? t('acad.program') : L[k], accessorFn: (r: Row) => r[k] ?? '' }) as ColumnDef<Row, unknown>),
    { id: 'act', header: '', enableSorting: false, cell: ({ row }) => (
      <div className="flex gap-2">
        <button className="btn btn-secondary" onClick={(e) => { e.stopPropagation(); setDetail(row.original); }}>{t('common.detail')}</button>
        {canEdit && <button className="btn btn-secondary" onClick={(e) => { e.stopPropagation(); setErrs([]); setForm({ mode: 'edit', values: { ...row.original }, orig: row.original[cols[0].key] }); }}>{t('common.edit')}</button>}
      </div>) },
  ];

  const submit = async () => {
    if (!form) return;
    const r = await upsertRecord(tab as DatasetKey, form.values, form.mode === 'edit' ? form.orig : undefined);
    setConfirm(false);
    if (r.ok) { toast('success', t('acad.saved')); setForm(null); setErrs([]); } else setErrs(r.errors);
  };
  const tabs: Tab[] = ['faculties', 'programs', 'students', 'lecturers'];

  return (
    <div>
      <PageHeader title={t('nav.academic')}>
        {canEdit && <button className="btn btn-primary" onClick={() => { setErrs([]); setForm({ mode: 'add', values: {} }); }}>{t('common.add')}</button>}
      </PageHeader>
      {!canEdit && <p className="mb-2 text-sm text-slate-600">{t('acad.readOnly')}</p>}
      <div role="tablist" aria-label={t('nav.academic')} className="mb-3 flex flex-wrap gap-1 border-b">
        {tabs.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`px-3 py-2 text-sm ${tab === k ? 'border-b-2 border-brand-600 font-semibold text-brand-700' : 'text-slate-600'}`} onClick={() => { setTab(k); setFacFilter(''); setProgFilter(''); }}>{t(`acad.${k}`)}</button>
        ))}
      </div>
      <ChartGrid>
        {tab === 'faculties' && <>
          <BarCard testId="chart-fac-prog" title={t('charts.progPerFaculty')} data={ch.facProg} horizontal unit={t('charts.unitProgram')} />
          <BarCard testId="chart-fac-stud" title={t('charts.studPerFaculty')} data={ch.facStud} horizontal unit={t('charts.unitStudent')} />
          <BarCard testId="chart-fac-lec" title={t('charts.lecPerFaculty')} data={ch.facLec} horizontal unit={t('charts.unitLecturer')} />
        </>}
        {tab === 'programs' && <>
          <BarCard testId="chart-prog-fac" title={t('charts.progPerFaculty')} data={categorize(countBy(rows, (r) => r.faculty), t('charts.other'))} horizontal unit={t('charts.unitProgram')} />
          <DonutCard testId="chart-prog-level" title={t('charts.progLevel')} data={ch.level} totalLabel={t('charts.progTotal')} />
        </>}
        {tab === 'students' && <>
          <DonutCard testId="chart-stud-status" title={t('charts.studStatus')} data={ch.stStatus} totalLabel={t('charts.studTotal')} />
          <BarCard testId="chart-stud-prog" title={t('charts.studPerProgram')} data={ch.stProg} horizontal unit={t('charts.unitStudent')} />
          <BarCard testId="chart-stud-year" title={t('charts.studYear')} data={ch.stYear} single unit={t('charts.unitStudent')} />
        </>}
        {tab === 'lecturers' && <>
          <BarCard testId="chart-lec-prog" title={t('charts.lecPerProgram')} data={ch.lecProg} horizontal unit={t('charts.unitLecturer')} />
          <BarCard testId="chart-lec-fac" title={t('charts.lecPerFaculty')} data={ch.facLec} horizontal unit={t('charts.unitLecturer')} />
        </>}
      </ChartGrid>
      <DataTable key={tab} data={rows} columns={columns} caption={`academic-${tab}`}
        toolbar={tab === 'programs' ? <SelectField id="fac" label={t('acad.faculty')} value={facFilter} onChange={setFacFilter} options={s.faculties.map((f) => ({ value: f.id, label: f.name }))} />
          : (tab === 'students' || tab === 'lecturers') ? <SelectField id="prog" label={t('acad.program')} value={progFilter} onChange={setProgFilter} options={s.programs.map((p) => ({ value: p.id, label: p.name }))} /> : undefined} />

      <Dialog open={!!detail} title={t('common.detail')} onClose={() => setDetail(null)} footer={<button className="btn btn-secondary" onClick={() => setDetail(null)}>{t('common.close')}</button>}>
        {detail && <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">{display[tab].map((k) => <><dt key={`${k}-t`} className="font-medium">{k === 'faculty' ? t('acad.faculty') : k === 'program' ? t('acad.program') : L[k]}</dt><dd key={`${k}-d`}>{detail[k] || '—'}</dd></>)}</dl>}
      </Dialog>

      <Dialog open={!!form} title={form ? t(form.mode === 'add' ? 'acad.addTitle' : 'acad.editTitle', { what: t(`acad.${tab}`) }) : ''} onClose={() => setForm(null)}
        footer={<><button className="btn btn-secondary" onClick={() => setForm(null)}>{t('common.cancel')}</button><button className="btn btn-primary" onClick={() => setConfirm(true)}>{t('common.save')}</button></>}>
        {form && (
          <form onSubmit={(e) => { e.preventDefault(); setConfirm(true); }}>
            {errs.length > 0 && <ul role="alert" className="mb-3 list-disc rounded border border-red-300 bg-red-50 p-2 pl-6 text-sm text-red-800">{errs.map((e, i) => <li key={i}>{e}</li>)}</ul>}
            {cols.map((c) => (
              <Field key={c.key} label={`${L[c.key] ?? c.label}${c.required ? ' *' : ''}`} htmlFor={`f-${c.key}`}>
                {c.key === 'status' ? (
                  <select id="f-status" className="input" value={form.values.status ?? 'active'} onChange={(e) => setForm({ ...form, values: { ...form.values, status: e.target.value } })}><option value="active">{t('acad.active')}</option><option value="inactive">{t('acad.inactive')}</option></select>
                ) : (
                  <input id={`f-${c.key}`} className="input" value={form.values[c.key] ?? ''} required={c.required}
                    onChange={(e) => setForm({ ...form, values: { ...form.values, [c.key]: e.target.value } })} />
                )}
              </Field>
            ))}
          </form>
        )}
      </Dialog>
      <ConfirmDialog open={confirm} title={t('common.confirm')} body={t('acad.confirmSave')} onConfirm={() => void submit()} onClose={() => setConfirm(false)} />
    </div>
  );
}
