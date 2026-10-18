import { useState } from 'react';
import { uid } from '../lib/store';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { DATASETS, isHelperSheet, MAX_ROWS, autoMap, columnGuide, parseWorkbook, templateCsv, templateFileName, templateXlsx, unmappedHeaders, validateFileMeta, validateMapping, validateRows, type ParsedSheet, type ValidationResult } from '../lib/importer';
import type { DatasetKey, ImportJob } from '../lib/types';
import { ConfirmDialog, ErrorBox, Field, PageHeader } from '../components/ui';
import { downloadBlob } from '../lib/exporter';

const KEYS = Object.keys(DATASETS) as DatasetKey[];
const dsLabel = (t: (k: string) => string, k: DatasetKey) => t(`acad.${k === 'accreditations' ? 'program' : k}`);

export default function ImportWizard() {
  const { t, i18n } = useTranslation();
  const { importContext, commitImport, data } = useStore();
  const [dataset, setDataset] = useState<DatasetKey>('programs');
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [fileError, setFileError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [idemKey, setIdemKey] = useState(() => uid());
  const [busy, setBusy] = useState(false);
  const [commitError, setCommitError] = useState('');

  const sheet = sheets[sheetIdx];
  const headers = sheet?.rows[0] ?? [];
  const spec = DATASETS[dataset];
  const lang = i18n.language === 'en' ? 'en' : 'id';
  const dsName = dataset === 'accreditations' ? t('nav.accreditation') : dsLabel(t, dataset);
  const guide = columnGuide(dataset, lang);

  const reset = () => { setIdemKey(uid()); setCommitError(''); setFileName(''); setSheets([]); setSheetIdx(0); setMapping({}); setResult(null); setProblems([]); setFileError(''); setJob(null); setConfirm(false); };

  const onFile = async (f: File | undefined) => {
    reset(); setCancelled(false);
    if (!f) return;
    const m = validateFileMeta(f.name, f.size);
    if (m) { setFileError(m); return; }
    try {
      const parsed = parseWorkbook(await f.arrayBuffer()).filter((s) => s.rows.length > 0 && !isHelperSheet(s.name));
      if (!parsed.length) { setFileError(t('imp.noSheet')); return; }
      setFileName(f.name); setSheets(parsed); setSheetIdx(0); setMapping(autoMap(dataset, parsed[0].rows[0]));
    } catch (e) { setFileError(`File tidak dapat dibaca: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const changeSheet = (i: number) => { setSheetIdx(i); setMapping(autoMap(dataset, sheets[i].rows[0])); setResult(null); setProblems([]); };
  const changeDataset = (k: DatasetKey) => { setDataset(k); reset(); setCancelled(false); };

  const validate = () => {
    setJob(null);
    const probs = validateMapping(dataset, headers, mapping);
    setProblems(probs);
    if (probs.length) { setResult(null); return; }
    const body = sheet.rows.slice(1);
    if (body.length > MAX_ROWS) { setProblems([t('imp.tooMany', { max: MAX_ROWS })]); return; }
    setIdemKey(uid()); // validasi baru = percobaan impor baru; retry commit memakai kunci yang sama
    setResult(validateRows(dataset, body, mapping, importContext()));
  };

  const run = async () => {
    if (!result || busy) return;
    setConfirm(false); setBusy(true); setCommitError('');
    try {
      setJob(await commitImport(dataset, result, fileName, idemKey));
      setResult(null);
    } catch (e) {
      // hasil tidak diketahui (mis. jaringan putus): pratinjau dipertahankan; coba lagi aman karena kunci idempotensi sama
      setCommitError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  const cancel = () => { reset(); setCancelled(true); };
  const unm = unmappedHeaders(headers, mapping);

  return (
    <div>
      <PageHeader title={t('imp.title')}>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary" data-testid="tpl-csv" onClick={() => downloadBlob(new Blob([templateCsv(dataset)], { type: 'text/csv' }), templateFileName(dataset, 'csv'))}>{t('imp.templateCsv', { name: dsName })}</button>
          <button className="btn btn-secondary" data-testid="tpl-xlsx" onClick={() => downloadBlob(new Blob([templateXlsx(dataset, lang, { faculties: data.faculties.map((f) => ({ code: f.code, name: f.name })), programs: data.programs.map((p) => ({ code: p.code, name: p.name, faculty: data.faculties.find((f) => f.id === p.faculty_id)?.name ?? '', level: p.level })) }) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), templateFileName(dataset, 'xlsx'))}>{t('imp.templateXlsx', { name: dsName })}</button>
        </div>
      </PageHeader>

      {commitError && <div className="mb-3"><ErrorBox message={commitError} onRetry={result ? () => void run() : undefined} /></div>}
      {cancelled && <p role="status" className="mb-3 rounded border border-slate-300 bg-slate-100 p-2 text-sm">{t('imp.cancelled')}</p>}

      {job && (
        <div role="status" data-testid="import-result" className={`card mb-3 ${job.status === 'success' ? 'border-green-300' : 'border-red-300'}`}>
          {job.status === 'success' ? (
            <>
              <h2 className="font-semibold text-green-800">{t('imp.done')}</h2>
              <p className="text-sm">{t('imp.doneBody', { added: job.rows_added, updated: job.rows_updated, unchanged: job.rows_unchanged, rejected: job.rows_rejected })}</p>
            </>
          ) : <ErrorBox message={t('imp.failed', { reason: job.failure_reason })} />}
          <div className="mt-3 flex gap-2"><Link className="btn btn-secondary" to="/riwayat-impor">{t('imp.viewHistory')}</Link><button className="btn btn-primary" onClick={() => { reset(); }}>{t('imp.again')}</button></div>
        </div>
      )}

      <section className="card mb-3">
        <h2 className="mb-2 font-semibold">{t('imp.step1')}</h2>
        <Field label={t('imp.dataset')} htmlFor="ds">
          <select id="ds" className="input max-w-xs" value={dataset} onChange={(e) => changeDataset(e.target.value as DatasetKey)}>
            {KEYS.map((k) => <option key={k} value={k}>{k === 'accreditations' ? t('nav.accreditation') : dsLabel(t, k)}</option>)}
          </select>
        </Field>
        <div data-testid="template-guide" className="mt-2">
          <h3 className="mb-1 text-sm font-semibold">{t('imp.guideTitle', { name: dsName })}</h3>
          <div className="overflow-x-auto rounded border">
            <table className="w-full min-w-max text-sm">
              <thead className="bg-slate-50"><tr><th className="th">{t('imp.colName')}</th><th className="th">{t('imp.colReq')}</th><th className="th">{t('imp.colFormat')}</th><th className="th">{t('imp.colExample')}</th></tr></thead>
              <tbody className="divide-y">{guide.map((g) => <tr key={g.key}><td className="td font-mono">{g.key}</td><td className="td">{g.required ? t('imp.yes') : t('imp.no')}</td><td className="td">{g.format}</td><td className="td font-mono">{g.example}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-slate-600">{t('imp.guideNote')}</p>
        </div>
      </section>

      <section className="card mb-3">
        <h2 className="mb-2 font-semibold">{t('imp.step2')}</h2>
        <Field label={t('imp.file')} htmlFor="file"><input id="file" key={fileName + (job ? 'j' : '')} className="input" type="file" accept=".xlsx,.csv" onChange={(e) => void onFile(e.target.files?.[0])} /></Field>
        {fileError && <ErrorBox message={fileError} />}
        {sheets.length > 1 && (
          <Field label={t('imp.step3')} htmlFor="sheet">
            <select id="sheet" className="input max-w-xs" value={sheetIdx} onChange={(e) => changeSheet(Number(e.target.value))}>{sheets.map((s, i) => <option key={s.name} value={i}>{s.name} ({s.rows.length - 1})</option>)}</select>
          </Field>
        )}
      </section>

      {sheet && (
        <section className="card mb-3">
          <h2 className="mb-2 font-semibold">{t('imp.step4')}</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {spec.columns.map((c) => (
              <div key={c.key}>
                <label className="label" htmlFor={`map-${c.key}`}>{c.label}{c.required ? ' *' : ''}</label>
                <select id={`map-${c.key}`} className="input" value={mapping[c.key] ?? -1} onChange={(e) => { setMapping({ ...mapping, [c.key]: Number(e.target.value) }); setResult(null); }}>
                  <option value={-1}>{t('imp.notMapped')}</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h || `(kolom ${i + 1})`}</option>)}
                </select>
              </div>
            ))}
          </div>
          {unm.length > 0 && <p className="mt-2 text-sm text-amber-800">{t('imp.unmapped', { list: unm.join(', ') })}</p>}
          {problems.length > 0 && <ul role="alert" className="mt-2 list-disc rounded border border-red-300 bg-red-50 p-2 pl-6 text-sm text-red-800">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary" onClick={validate}>{t('imp.validate')}</button>
            <button className="btn btn-secondary" onClick={cancel}>{t('imp.cancel')}</button>
          </div>
        </section>
      )}

      {result && (
        <section className="card mb-3" data-testid="import-preview">
          <h2 className="mb-2 font-semibold">{t('imp.step5')}</h2>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {([['read', result.summary.read], ['valid', result.summary.valid], ['invalid', result.summary.invalid], ['added', result.summary.added], ['updated', result.summary.updated], ['unchanged', result.summary.unchanged], ['conflicts', result.summary.conflicts], ['warnings', result.summary.warnings]] as const).map(([k, v]) => (
              <div key={k} className="rounded border p-2"><dt className="text-xs text-slate-600">{t(`imp.${k}`)}</dt><dd className="text-lg font-semibold" data-testid={`sum-${k}`}>{v}</dd></div>
            ))}
          </dl>

          {result.errors.length > 0 && (
            <div className="mt-3">
              <h3 className="mb-1 text-sm font-semibold">{t('imp.errorsTitle')}</h3>
              <div className="max-h-64 overflow-auto rounded border">
                <table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="th">{t('imp.row')}</th><th className="th">{t('imp.column')}</th><th className="th">{t('imp.message')}</th></tr></thead>
                  <tbody className="divide-y">{result.errors.slice(0, 500).map((e, i) => <tr key={i}><td className="td">{e.row}</td><td className="td">{e.column}</td><td className="td">{e.severity === 'warning' ? '⚠ ' : '✖ '}{e.message}</td></tr>)}</tbody></table>
              </div>
            </div>
          )}

          <h3 className="mb-1 mt-3 text-sm font-semibold">{t('imp.preview')}</h3>
          <div className="overflow-x-auto rounded border">
            <table className="w-full min-w-max text-sm"><thead className="bg-slate-50"><tr><th className="th">{t('imp.row')}</th><th className="th">{t('imp.state')}</th>{spec.columns.map((c) => <th key={c.key} className="th">{c.key}</th>)}</tr></thead>
              <tbody className="divide-y">{result.rows.slice(0, 20).map((r) => <tr key={r.row}><td className="td">{r.row}</td><td className="td">{r.state}</td>{spec.columns.map((c) => <td key={c.key} className="td">{r.values[c.key]}</td>)}</tr>)}</tbody></table>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn btn-primary" disabled={result.summary.valid === 0 || busy} title={result.summary.valid === 0 ? t('imp.allInvalid') : undefined} onClick={() => setConfirm(true)}>{t('imp.commit')}</button>
            <button className="btn btn-secondary" onClick={cancel}>{t('imp.cancel')}</button>
            {result.summary.valid === 0 && <span className="text-sm text-red-700">{t('imp.allInvalid')}</span>}
          </div>
        </section>
      )}

      <ConfirmDialog open={confirm} title={t('imp.step6')} body={t('imp.confirmText', { n: result?.summary.valid ?? 0, dataset, rejected: result?.summary.invalid ?? 0 })} confirmLabel={t('imp.commit')} onConfirm={() => void run()} onClose={() => setConfirm(false)} />
    </div>
  );
}
