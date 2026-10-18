import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { useStore } from '../lib/store';
import { useScoped } from '../lib/selectors';
import { can, programInScope } from '../lib/permissions';
import { safeFileName, validateDocument } from '../lib/files';
import { downloadBlob } from '../lib/exporter';
import type { DocumentRec } from '../lib/types';
import { DataTable, Dialog, ErrorBox, Field, PageHeader, SelectField, useToast } from '../components/ui';

const TYPES = ['sk', 'led', 'lkps', 'other'] as const;

export default function Documents() {
  const { t } = useTranslation();
  const { user, scope, data, addDocument } = useStore();
  const s = useScoped();
  const toast = useToast();
  const [type, setType] = useState('');
  const [prog, setProg] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', doc_type: 'sk', program_id: '', accreditation_id: '' });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const canUpload = !!user && can(user.role, 'uploadDocument');

  const rows = s.documents.filter((d) => (!type || d.doc_type === type) && (!prog || d.program_id === prog));
  const uploadPrograms = s.programs; // sudah terbatas oleh cakupan; diperiksa ulang di store

  const guarded = (d: DocumentRec, mode: 'open' | 'download') => {
    const p = data.programs.find((x) => x.id === d.program_id);
    if (!p || !scope || !programInScope(scope, p)) { toast('error', t('docs.denied')); return; }
    if (!d.blob) { toast('error', t('docs.notStored')); return; }
    if (mode === 'download') downloadBlob(d.blob, d.name);
    else { const u = URL.createObjectURL(d.blob); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60_000); }
  };

  const columns: ColumnDef<DocumentRec, unknown>[] = [
    { header: t('docs.name'), accessorKey: 'name' },
    { id: 'type', header: t('docs.type'), accessorFn: (d) => t(`docs.types.${d.doc_type}`) },
    { id: 'program', header: t('docs.program'), accessorFn: (d) => s.progMap.get(d.program_id)?.name ?? '' },
    { id: 'at', header: t('docs.uploadedAt'), accessorFn: (d) => d.uploaded_at, cell: ({ row }) => new Date(row.original.uploaded_at).toLocaleString() },
    { header: t('docs.uploadedBy'), accessorKey: 'uploaded_by' },
    { id: 'act', header: '', enableSorting: false, cell: ({ row }) => <div className="flex gap-2"><button className="btn btn-secondary" onClick={() => guarded(row.original, 'open')}>{t('common.open')}</button><button className="btn btn-secondary" onClick={() => guarded(row.original, 'download')}>{t('common.download')}</button></div> },
  ];

  const submit = async () => {
    setErr('');
    if (!file) { setErr(t('common.required') + ': ' + t('docs.file')); return; }
    if (!form.program_id) { setErr(t('common.required') + ': ' + t('docs.program')); return; }
    try {
      const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const bad = validateDocument(file.name, file.type, file.size, head);
      if (bad) { setErr(bad); return; }
      const name = safeFileName(form.name.trim() || file.name);
      addDocument({ name, doc_type: form.doc_type, program_id: form.program_id, accreditation_id: form.accreditation_id || null, size: file.size, mime: file.type, blob: file });
      toast('success', t('docs.uploaded'));
      setOpen(false); setFile(null); setForm({ name: '', doc_type: 'sk', program_id: '', accreditation_id: '' });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div>
      <PageHeader title={t('docs.title')}>
        <button className="btn btn-primary" disabled={!canUpload} title={!canUpload ? t('docs.noUpload') : undefined} onClick={() => { setErr(''); setOpen(true); }}>{t('docs.upload')}</button>
      </PageHeader>
      <p className="mb-3 text-xs text-slate-600">{t('docs.privateNote')}</p>
      <DataTable data={rows} columns={columns} caption="documents"
        toolbar={<>
          <SelectField id="d-type" label={t('docs.type')} value={type} onChange={setType} options={TYPES.map((k) => ({ value: k, label: t(`docs.types.${k}`) }))} />
          <SelectField id="d-prog" label={t('docs.program')} value={prog} onChange={setProg} options={s.programs.map((p) => ({ value: p.id, label: p.name }))} />
        </>} />

      <Dialog open={open} title={t('docs.upload')} onClose={() => setOpen(false)} footer={<><button className="btn btn-secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</button><button className="btn btn-primary" onClick={() => void submit()}>{t('docs.upload')}</button></>}>
        {err && <div className="mb-3"><ErrorBox message={err} onRetry={() => setErr('')} /></div>}
        <Field label={t('docs.name')} htmlFor="u-name"><input id="u-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label={t('docs.type')} htmlFor="u-type"><select id="u-type" className="input" value={form.doc_type} onChange={(e) => setForm({ ...form, doc_type: e.target.value })}>{TYPES.map((k) => <option key={k} value={k}>{t(`docs.types.${k}`)}</option>)}</select></Field>
        <Field label={`${t('docs.program')} *`} htmlFor="u-prog"><select id="u-prog" className="input" value={form.program_id} onChange={(e) => setForm({ ...form, program_id: e.target.value, accreditation_id: '' })}><option value="">—</option>{uploadPrograms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label={t('docs.accreditation')} htmlFor="u-acc"><select id="u-acc" className="input" value={form.accreditation_id} onChange={(e) => setForm({ ...form, accreditation_id: e.target.value })}><option value="">—</option>{s.accreditations.filter((a) => a.program_id === form.program_id).map((a) => <option key={a.id} value={a.id}>{a.agency} · {a.rank} · {a.end_date ?? '—'}</option>)}</select></Field>
        <Field label={`${t('docs.file')} *`} htmlFor="u-file"><input id="u-file" className="input" type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <p className="text-xs text-slate-600">{t('docs.allowed')}</p>
      </Dialog>
    </div>
  );
}
