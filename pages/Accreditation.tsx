import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { useStore } from '../lib/store';
import { useScoped, type AccRow } from '../lib/selectors';
import { can } from '../lib/permissions';
import { formatDMY, parseCalendarDate } from '../lib/accreditation';
import { RENEWAL_STATUSES, type RenewalStatus } from '../lib/types';
import { BarCard, ChartGrid, DonutCard, STATUS_COLOR, StackedCard, categorize, countBy } from '../components/charts';
import { ConfirmDialog, DataTable, DateField, Dialog, Field, PageHeader, RenewalBadge, SelectField, StatusBadge, useToast } from '../components/ui';

const dateField = z.string().refine((v) => v === '' || parseCalendarDate(v) !== null, 'Tanggal tidak valid (DD/MM/YYYY)');
const schema = z.object({
  agency: z.string().trim().min(1, 'Wajib diisi').max(200),
  rank: z.string().trim().min(1, 'Wajib diisi').max(100),
  start_date: dateField, end_date: dateField,
  sk_number: z.string().trim().max(100),
  renewal_status: z.enum(RENEWAL_STATUSES as [RenewalStatus, ...RenewalStatus[]]),
}).refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { path: ['end_date'], message: 'Tanggal akhir sebelum tanggal mulai' });
type FormVals = z.infer<typeof schema>;

export default function Accreditation() {
  const { t } = useTranslation();
  const { user, data, updateAccreditation, openDocument } = useStore();
  const s = useScoped();
  const toast = useToast();
  const [f, setF] = useState({ faculty: '', program: '', agency: '', rank: '', validity: '', renewal: '' });
  const [sel, setSel] = useState<AccRow | null>(null);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<FormVals | null>(null);
  const canEdit = !!user && can(user.role, 'editAccreditation');

  const rows = useMemo(() => s.accreditations.filter((a) =>
    (!f.faculty || a.faculty_id === f.faculty) && (!f.program || a.program_id === f.program) && (!f.agency || a.agency === f.agency) &&
    (!f.rank || a.rank === f.rank) && (!f.validity || a.validity === f.validity) && (!f.renewal || a.renewal_status === f.renewal)), [s.accreditations, f]);

  const VALIDITY = ['active', 'expiring', 'expired', 'incomplete'] as const;
  const charts = useMemo(() => {
    const status = VALIDITY.map((k) => ({ name: t(`status.${k}`), value: rows.filter((r) => r.validity === k).length, color: STATUS_COLOR[k] }));
    const rank = categorize(countBy(rows, (r) => r.rank), t('charts.other'));
    const year = countBy(rows.filter((r) => r.end_date), (r) => (r.end_date ?? '').slice(0, 4)).sort((a, b) => a.name.localeCompare(b.name));
    const facNames = [...new Set(rows.map((r) => r.faculty_name))].sort();
    const byFac = facNames.map((n) => ({ name: n, ...Object.fromEntries(VALIDITY.map((k) => [k, rows.filter((r) => r.faculty_name === n && r.validity === k).length])) }));
    return { status, rank, year, byFac };
  }, [rows, t]);
  const uniq = (k: 'agency' | 'rank') => [...new Set(s.accreditations.map((a) => a[k]))].sort().map((v) => ({ value: v, label: v }));
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const columns: ColumnDef<AccRow, unknown>[] = [
    { header: t('acc.program'), accessorKey: 'program_name' },
    { header: t('acc.faculty'), accessorKey: 'faculty_name' },
    { header: t('acc.agency'), accessorKey: 'agency' },
    { header: t('acc.rank'), accessorKey: 'rank' },
    { header: t('acc.start'), accessorFn: (r) => r.start_date ?? '', cell: (c) => formatDMY(c.getValue() as string) || t('acc.noDate') },
    { header: t('acc.end'), accessorFn: (r) => r.end_date ?? '', cell: (c) => formatDMY(c.getValue() as string) || t('acc.noDate') },
    { id: 'days', header: t('acc.days'), accessorFn: (r) => r.days ?? 1e9, cell: ({ row }) => (row.original.days === null ? t('acc.noDate') : row.original.days < 0 ? t('acc.daysOver', { count: -row.original.days }) : t('acc.daysFmt', { count: row.original.days })) },
    { id: 'validity', header: t('acc.validity'), accessorFn: (r) => t(`status.${r.validity}`), cell: ({ row }) => <StatusBadge status={row.original.validity} /> },
    { id: 'renewal', header: t('acc.renewal'), accessorFn: (r) => t(`renewal.${r.renewal_status}`), cell: ({ row }) => <RenewalBadge status={row.original.renewal_status} /> },
    { header: t('acc.sk'), accessorKey: 'sk_number' },
    { id: 'docs', header: t('acc.docs'), accessorFn: (r) => r.doc_count, cell: ({ row }) => (row.original.doc_count ? t('acc.docsCount', { count: row.original.doc_count }) : t('acc.noDocs')) },
    { id: 'act', header: '', enableSorting: false, cell: ({ row }) => <button className="btn btn-secondary" onClick={(e) => { e.stopPropagation(); setSel(row.original); setEditing(false); }}>{t('common.detail')}</button> },
  ];

  const { register, control, handleSubmit, reset, formState: { errors } } = useForm<FormVals>({ resolver: zodResolver(schema) });
  const startEdit = () => {
    if (!sel) return;
    reset({ agency: sel.agency, rank: sel.rank, start_date: sel.start_date ?? '', end_date: sel.end_date ?? '', sk_number: sel.sk_number, renewal_status: sel.renewal_status });
    setEditing(true);
  };
  const confirmSave = async () => {
    if (!sel || !pending) return;
    try {
      await updateAccreditation(sel.id, { ...pending, start_date: pending.start_date || null, end_date: pending.end_date || null });
      toast('success', t('acc.saved'));
      setPending(null); setEditing(false); setSel(null);
    } catch (e) { toast('error', e instanceof Error ? e.message : String(e)); setPending(null); }
  };

  const hist = sel ? data.audit.filter((a) => a.entity === 'accreditations' && a.entity_id === sel.id) : [];
  const docs = sel ? s.documents.filter((d) => d.accreditation_id === sel.id) : [];
  const activeFilters = Object.entries(f).filter(([, v]) => v).length;

  return (
    <div>
      <PageHeader title={t('nav.accreditation')} />
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
        <SelectField id="f-faculty" label={t('acc.faculty')} value={f.faculty} onChange={set('faculty')} options={s.faculties.map((x) => ({ value: x.id, label: x.name }))} />
        <SelectField id="f-program" label={t('acc.filterProgram')} value={f.program} onChange={set('program')} options={s.programs.map((x) => ({ value: x.id, label: x.name }))} />
        <SelectField id="f-agency" label={t('acc.agency')} value={f.agency} onChange={set('agency')} options={uniq('agency')} />
        <SelectField id="f-rank" label={t('acc.rank')} value={f.rank} onChange={set('rank')} options={uniq('rank')} />
        <SelectField id="f-validity" label={t('acc.validity')} value={f.validity} onChange={set('validity')} options={(['active', 'expiring', 'expired', 'incomplete'] as const).map((k) => ({ value: k, label: t(`status.${k}`) }))} />
        <SelectField id="f-renewal" label={t('acc.renewal')} value={f.renewal} onChange={set('renewal')} options={RENEWAL_STATUSES.map((k) => ({ value: k, label: t(`renewal.${k}`) }))} />
      </div>
      {activeFilters > 0 && <p className="mb-2 text-xs text-slate-600">{t('common.filters')}: {activeFilters} <button className="ml-2 underline" onClick={() => setF({ faculty: '', program: '', agency: '', rank: '', validity: '', renewal: '' })}>Reset</button></p>}
      <ChartGrid>
        <DonutCard testId="chart-acc-status" title={t('charts.accStatus')} data={charts.status} totalLabel={t('charts.accTotal')} />
        <BarCard testId="chart-acc-rank" title={t('charts.accRank')} data={charts.rank} horizontal unit={t('charts.unitAcc')} />
        <BarCard testId="chart-acc-year" title={t('charts.accYear')} data={charts.year} single unit={t('charts.unitAcc')} />
        <div className="md:col-span-2 xl:col-span-3"><StackedCard testId="chart-acc-faculty" title={t('charts.accFaculty')} rows={charts.byFac} unit={t('charts.unitAcc')} series={VALIDITY.map((k) => ({ key: k, label: t(`status.${k}`), color: STATUS_COLOR[k] }))} /></div>
      </ChartGrid>
      <DataTable data={rows} columns={columns} caption="accreditation" onRowClick={(r) => { setSel(r); setEditing(false); }} />

      <Dialog open={!!sel} title={`${t('acc.detail')}: ${sel?.program_name ?? ''}`} onClose={() => { setSel(null); setEditing(false); }}
        footer={!editing ? <>{canEdit ? <button className="btn btn-primary" onClick={startEdit}>{t('acc.edit')}</button> : <span className="text-xs text-slate-500">{t('acc.onlyAdmin')}</span>}<button className="btn btn-secondary" onClick={() => setSel(null)}>{t('common.close')}</button></> : undefined}>
        {sel && !editing && (
          <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="font-medium">{t('acc.faculty')}</dt><dd>{sel.faculty_name}</dd>
            <dt className="font-medium">{t('acc.agency')}</dt><dd>{sel.agency}</dd>
            <dt className="font-medium">{t('acc.rank')}</dt><dd>{sel.rank}</dd>
            <dt className="font-medium">{t('acc.start')}</dt><dd>{formatDMY(sel.start_date) || t('acc.noDate')}</dd>
            <dt className="font-medium">{t('acc.end')}</dt><dd>{formatDMY(sel.end_date) || t('acc.noDate')}</dd>
            <dt className="font-medium">{t('acc.validity')}</dt><dd><StatusBadge status={sel.validity} /></dd>
            <dt className="font-medium">{t('acc.renewal')}</dt><dd><RenewalBadge status={sel.renewal_status} /></dd>
            <dt className="font-medium">{t('acc.sk')}</dt><dd>{sel.sk_number || t('acc.noDate')}</dd>
            <dt className="font-medium">{t('acc.docs')}</dt>
            <dd>{docs.length === 0 ? t('acc.noDocs') : <ul>{docs.map((d) => <li key={d.id}>{d.name}
              <button className="ml-2 underline" onClick={() => void openDocument(d, 'download').catch((e: Error) => toast('error', e.message))}>{t('common.download')}</button></li>)}</ul>}</dd>
            <dt className="font-medium">{t('acc.history')}</dt>
            <dd>{hist.length === 0 ? t('common.none') : <ul className="text-xs">{hist.map((h) => <li key={h.id}>{new Date(h.at).toLocaleString()} · {h.actor}: {h.detail}</li>)}</ul>}</dd>
          </dl>
        )}
        {sel && editing && (
          <form onSubmit={handleSubmit((v) => setPending(v))} noValidate>
            <Field label={t('acc.agency')} htmlFor="e-agency" error={errors.agency?.message}><input id="e-agency" className="input" {...register('agency')} /></Field>
            <Field label={t('acc.rank')} htmlFor="e-rank" error={errors.rank?.message}><input id="e-rank" className="input" {...register('rank')} /></Field>
            <Field label={`${t('acc.start')} (DD/MM/YYYY)`} htmlFor="e-start" error={errors.start_date?.message}><Controller control={control} name="start_date" render={({ field }) => <DateField id="e-start" value={field.value ?? ''} onChange={field.onChange} invalid={!!errors.start_date} pickLabel={t('acc.pickDate')} />} /></Field>
            <Field label={`${t('acc.end')} (DD/MM/YYYY)`} htmlFor="e-end" error={errors.end_date?.message}><Controller control={control} name="end_date" render={({ field }) => <DateField id="e-end" value={field.value ?? ''} onChange={field.onChange} invalid={!!errors.end_date} pickLabel={t('acc.pickDate')} />} /></Field>
            <Field label={t('acc.sk')} htmlFor="e-sk" error={errors.sk_number?.message}><input id="e-sk" className="input" {...register('sk_number')} /></Field>
            <Field label={t('acc.renewal')} htmlFor="e-ren"><select id="e-ren" className="input" {...register('renewal_status')}>{RENEWAL_STATUSES.map((k) => <option key={k} value={k}>{t(`renewal.${k}`)}</option>)}</select></Field>
            <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={() => setEditing(false)}>{t('common.cancel')}</button><button type="submit" className="btn btn-primary">{t('common.save')}</button></div>
          </form>
        )}
      </Dialog>
      <ConfirmDialog open={!!pending} title={t('common.confirm')} body={t('acad.confirmSave')} onConfirm={() => void confirmSave()} onClose={() => setPending(null)} />
    </div>
  );
}
