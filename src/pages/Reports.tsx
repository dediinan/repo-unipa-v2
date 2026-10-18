import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { useScoped } from '../lib/selectors';
import { downloadBlob, toCsv, toXlsxBytes } from '../lib/exporter';
import { PageHeader, SelectField, useToast } from '../components/ui';

type Ds = 'accreditations' | 'programs' | 'students' | 'lecturers';

export default function Reports() {
  const { t } = useTranslation();
  const { today, logAudit } = useStore();
  const s = useScoped();
  const toast = useToast();
  const [ds, setDs] = useState<Ds>('accreditations');
  const [fac, setFac] = useState('');
  const [prog, setProg] = useState('');
  const [validity, setValidity] = useState('');

  const { headers, rows } = useMemo(() => {
    const inProg = (pid: string) => (!prog || pid === prog) && (!fac || s.progMap.get(pid)?.faculty_id === fac);
    const pn = (id: string) => s.progMap.get(id)?.name ?? '';
    switch (ds) {
      case 'accreditations': return { headers: ['Program studi', 'Fakultas', 'Lembaga', 'Peringkat', 'Tanggal mulai', 'Tanggal akhir', 'Sisa hari', 'Status masa berlaku', 'Status perpanjangan', 'Nomor SK'],
        rows: s.accreditations.filter((a) => inProg(a.program_id) && (!validity || a.validity === validity)).map((a) => [a.program_name, a.faculty_name, a.agency, a.rank, a.start_date ?? '', a.end_date ?? '', a.days ?? '', t(`status.${a.validity}`), t(`renewal.${a.renewal_status}`), a.sk_number]) };
      case 'programs': return { headers: ['Kode', 'Nama', 'Fakultas', 'Jenjang'], rows: s.programs.filter((p) => inProg(p.id)).map((p) => [p.code, p.name, s.facMap.get(p.faculty_id)?.name ?? '', p.level]) };
      case 'students': return { headers: ['NIM', 'Nama', 'Program studi', 'Status', 'Tahun masuk'], rows: s.students.filter((x) => inProg(x.program_id)).map((x) => [x.nim, x.name, pn(x.program_id), x.status, x.entry_year ?? '']) };
      case 'lecturers': return { headers: ['NIDN/NIP', 'Nama', 'Program studi'], rows: s.lecturers.filter((x) => inProg(x.program_id)).map((x) => [x.nidn, x.name, pn(x.program_id)]) };
    }
  }, [ds, fac, prog, validity, s, t]);

  const filtersText = [fac && `fakultas=${s.facMap.get(fac)?.name}`, prog && `prodi=${s.progMap.get(prog)?.name}`, validity && ds === 'accreditations' && `status=${validity}`].filter(Boolean).join(', ');

  const doExport = async (kind: 'csv' | 'xlsx') => {
    if (rows.length === 0) { toast('error', t('rep.noRows')); return; }
    try {
      const file = `unipa_${ds}_${today}.${kind}`;
      await logAudit('export', ds, `${file}; ${rows.length} baris; filter: ${filtersText || '-'}`); // dicatat dulu: bila gagal, ekspor tidak dilakukan
      const blob = kind === 'csv'
        ? new Blob(['﻿' + toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' })
        : new Blob([toXlsxBytes(ds, headers, rows) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      downloadBlob(blob, file);
      toast('success', t('rep.exported', { file, count: rows.length }));
    } catch (e) { toast('error', t('rep.fail', { reason: e instanceof Error ? e.message : String(e) })); }
  };

  return (
    <div>
      <PageHeader title={t('rep.title')} />
      <p className="mb-3 text-xs text-slate-600">{t('rep.scopeNote')}</p>
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <SelectField id="r-ds" all={false} label={t('rep.dataset')} value={ds} onChange={(v) => setDs(v as Ds)} options={[{ value: 'accreditations', label: t('nav.accreditation') }, { value: 'programs', label: t('acad.programs') }, { value: 'students', label: t('acad.students') }, { value: 'lecturers', label: t('acad.lecturers') }]} />
        <SelectField id="r-fac" label={t('acad.faculty')} value={fac} onChange={setFac} options={s.faculties.map((f) => ({ value: f.id, label: f.name }))} />
        <SelectField id="r-prog" label={t('acad.program')} value={prog} onChange={setProg} options={s.programs.map((p) => ({ value: p.id, label: p.name }))} />
        {ds === 'accreditations' && <SelectField id="r-val" label={t('acc.validity')} value={validity} onChange={setValidity} options={(['active', 'expiring', 'expired', 'incomplete'] as const).map((k) => ({ value: k, label: t(`status.${k}`) }))} />}
      </div>
      {filtersText && <p className="mb-2 text-sm">{t('rep.activeFilters', { f: filtersText })}</p>}
      <p className="mb-3 font-medium" data-testid="row-preview">{t('rep.preview', { count: rows.length })}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={rows.length === 0} title={rows.length === 0 ? t('rep.noRows') : undefined} onClick={() => void doExport('csv')}>{t('rep.csv')}</button>
        <button className="btn btn-primary" disabled={rows.length === 0} title={rows.length === 0 ? t('rep.noRows') : undefined} onClick={() => void doExport('xlsx')}>{t('rep.xlsx')}</button>
      </div>
    </div>
  );
}
