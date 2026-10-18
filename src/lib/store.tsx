import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Accreditation, AppUser, AuditLog, DatasetKey, DocumentRec, ImportErrorRec, ImportJob, RenewalStatus, Role } from './types';
import { buildDemoState, type DemoState } from './demoData';
import { todayJayapura } from './accreditation';
import { scopeOf, type Scope } from './permissions';
import { DATASETS, validateRows, type ValidationResult, type ImportContext } from './importer';

const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const SUPABASE_CONFIGURED = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

interface Full extends DemoState {
  documents: DocumentRec[]; importJobs: ImportJob[]; audit: AuditLog[];
}

interface Ctx {
  isDemo: true;
  today: string;
  data: Full;
  user: AppUser | null;
  scope: Scope | null;
  loginDemo: (userId: string) => void;
  logout: () => void;
  importContext: () => ImportContext;
  commitImport: (dataset: DatasetKey, v: ValidationResult, fileName: string, opts?: { forceFail?: string }) => ImportJob;
  updateAccreditation: (id: string, patch: Partial<Pick<Accreditation, 'agency' | 'rank' | 'start_date' | 'end_date' | 'sk_number' | 'renewal_status'>>) => void;
  addDocument: (d: Omit<DocumentRec, 'id' | 'uploaded_at' | 'uploaded_by'>) => void;
  setUserRole: (userId: string, role: Role) => void;
  setUserActive: (userId: string, active: boolean) => void;
  logAudit: (action: string, entity: string, detail: string) => void;
  upsertRecord: (dataset: DatasetKey, values: Record<string, string>) => { ok: true } | { ok: false; errors: string[] };
  dataVersion: number;
}

const StoreCtx = createContext<Ctx | null>(null);

function loadSession(): string | null {
  try { return sessionStorage.getItem('unipa.demoUser'); } catch { return null; }
}

export function StoreProvider({ children, today: todayOverride }: { children: ReactNode; today?: string }) {
  const today = todayOverride ?? todayJayapura();
  const [data, setData] = useState<Full>(() => ({ ...buildDemoState(today), documents: [], importJobs: [], audit: [] }));
  const [userId, setUserId] = useState<string | null>(() => loadSession());
  const [version, setVersion] = useState(0);

  const user = useMemo(() => data.users.find((u) => u.id === userId && u.active) ?? null, [data.users, userId]);
  const scope = useMemo(() => (user ? scopeOf(user) : null), [user]);

  const mutate = useCallback((fn: (d: Full) => Full) => { setData((d) => fn(d)); setVersion((v) => v + 1); }, []);

  const audit = useCallback((d: Full, actor: string, action: string, entity: string, detail: string): Full => ({
    ...d, audit: [{ id: uid(), at: new Date().toISOString(), actor, action, entity, detail }, ...d.audit].slice(0, 500),
  }), []);

  const loginDemo = (id: string) => {
    setUserId(id);
    try { sessionStorage.setItem('unipa.demoUser', id); } catch { /* ignore */ }
  };
  const logout = () => {
    setUserId(null);
    try { sessionStorage.removeItem('unipa.demoUser'); } catch { /* ignore */ }
  };

  const importContext = (): ImportContext => ({
    faculties: data.faculties, programs: data.programs, students: data.students, lecturers: data.lecturers, accreditations: data.accreditations,
    scope: scope ?? { all: false, facultyId: null, programId: null },
  });

  const commitImport: Ctx['commitImport'] = (dataset, v, fileName, opts) => {
    if (!user || user.role !== 'admin') throw new Error('Tidak berwenang mengimpor.');
    const errors: ImportErrorRec[] = v.errors;
    const base: Omit<ImportJob, 'status'> = {
      id: uid(), file_name: fileName, dataset, uploaded_by: user.name, created_at: new Date().toISOString(),
      rows_read: v.summary.read, rows_ok: v.summary.valid, rows_rejected: v.summary.invalid,
      rows_added: 0, rows_updated: 0, rows_unchanged: v.summary.unchanged, errors,
    };
    try {
      // Atomik: seluruh perubahan dihitung pada salinan; hanya diterapkan bila tidak ada kegagalan.
      if (opts?.forceFail) throw new Error(opts.forceFail);
      const next = applyRows(data, dataset, v);
      const job: ImportJob = { ...base, status: 'success', rows_added: v.summary.added, rows_updated: v.summary.updated };
      mutate((d) => audit({ ...next, importJobs: [job, ...d.importJobs], documents: d.documents, audit: d.audit }, user.name, 'import', dataset, `${fileName}: +${job.rows_added} ~${job.rows_updated}`));
      return job;
    } catch (e) {
      const job: ImportJob = { ...base, status: 'failed', rows_ok: 0, failure_reason: e instanceof Error ? e.message : String(e) };
      mutate((d) => audit({ ...d, importJobs: [job, ...d.importJobs] }, user.name, 'import_failed', dataset, `${fileName}: ${job.failure_reason}`));
      return job;
    }
  };

  const updateAccreditation: Ctx['updateAccreditation'] = (id, patch) => {
    if (!user || user.role !== 'admin') throw new Error('Tidak berwenang.');
    mutate((d) => {
      const old = d.accreditations.find((a) => a.id === id);
      if (!old) return d;
      const changes = (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => (old[k] ?? '') !== (patch[k] ?? '')).map((k) => `${k}: "${old[k] ?? ''}" → "${patch[k] ?? ''}"`);
      if (!changes.length) return d;
      return audit({ ...d, accreditations: d.accreditations.map((a) => (a.id === id ? { ...a, ...patch } : a)) }, user.name, 'update', `accreditation:${id}`, changes.join('; '));
    });
  };

  const addDocument: Ctx['addDocument'] = (doc) => {
    if (!user || !['admin', 'kaprodi'].includes(user.role)) throw new Error('Tidak berwenang.');
    const prog = data.programs.find((p) => p.id === doc.program_id);
    if (!prog || (user.role === 'kaprodi' && user.program_id !== prog.id)) throw new Error('Prodi di luar cakupan akses.');
    mutate((d) => audit({ ...d, documents: [{ ...doc, id: uid(), uploaded_at: new Date().toISOString(), uploaded_by: user.name }, ...d.documents] }, user.name, 'upload', 'document', doc.name));
  };

  const setUserRole: Ctx['setUserRole'] = (id, role) => {
    if (!user || user.role !== 'admin' || user.id === id) throw new Error('Tidak berwenang.');
    mutate((d) => {
      const old = d.users.find((u) => u.id === id);
      if (!old) return d;
      return audit({ ...d, users: d.users.map((u) => (u.id === id ? { ...u, role } : u)) }, user.name, 'role_change', `user:${old.email}`, `${old.role} → ${role}`);
    });
  };
  const setUserActive: Ctx['setUserActive'] = (id, active) => {
    if (!user || user.role !== 'admin' || user.id === id) throw new Error('Tidak berwenang.');
    mutate((d) => {
      const old = d.users.find((u) => u.id === id);
      if (!old) return d;
      return audit({ ...d, users: d.users.map((u) => (u.id === id ? { ...u, active } : u)) }, user.name, 'account_status', `user:${old.email}`, `active: ${old.active} → ${active}`);
    });
  };
  const logAudit: Ctx['logAudit'] = (action, entity, detail) => {
    if (!user) return;
    mutate((d) => audit(d, user.name, action, entity, detail));
  };

  const upsertRecord: Ctx['upsertRecord'] = (dataset, values) => {
    if (!user || user.role !== 'admin') return { ok: false, errors: ['Tidak berwenang.'] };
    const cols = DATASETS[dataset].columns;
    const mapping = Object.fromEntries(cols.map((c, i) => [c.key, i]));
    const v = validateRows(dataset, [cols.map((c) => values[c.key] ?? '')], mapping, importContext());
    const errs = v.errors.filter((e) => e.severity === 'error').map((e) => `${e.column}: ${e.message}`);
    if (errs.length) return { ok: false, errors: errs };
    try {
      const next = applyRows(data, dataset, v);
      const row = v.rows[0];
      mutate((d) => audit({ ...next, documents: d.documents, importJobs: d.importJobs, audit: d.audit, users: d.users }, user.name, row.state === 'new' ? 'create' : 'update', dataset, JSON.stringify(row.values)));
      return { ok: true };
    } catch (e) { return { ok: false, errors: [e instanceof Error ? e.message : String(e)] }; }
  };

  const value: Ctx = { isDemo: true, today, data, user, scope, loginDemo, logout, importContext, commitImport, updateAccreditation, addDocument, setUserRole, setUserActive, logAudit, upsertRecord, dataVersion: version };
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

/** Terapkan baris valid (new/update) secara murni; melempar error bila rujukan hilang sehingga tidak ada perubahan parsial. */
export function applyRows(d: Full, dataset: DatasetKey, v: ValidationResult): Full {
  const out: Full = { ...d, faculties: [...d.faculties], programs: [...d.programs], students: [...d.students], lecturers: [...d.lecturers], accreditations: [...d.accreditations] };
  const fac = (code: string) => { const f = out.faculties.find((x) => x.code === code); if (!f) throw new Error(`Fakultas "${code}" tidak ditemukan saat commit.`); return f; };
  const prog = (code: string) => { const p = out.programs.find((x) => x.code === code); if (!p) throw new Error(`Prodi "${code}" tidak ditemukan saat commit.`); return p; };
  for (const r of v.rows) {
    if (r.state !== 'new' && r.state !== 'update') continue;
    const x = r.values;
    switch (dataset) {
      case 'faculties': {
        const i = out.faculties.findIndex((f) => f.code === x.code);
        if (i >= 0) out.faculties[i] = { ...out.faculties[i], name: x.name }; else out.faculties.push({ id: uid(), code: x.code, name: x.name });
        break;
      }
      case 'programs': {
        const f = fac(x.faculty_code);
        const i = out.programs.findIndex((p) => p.code === x.code);
        const rec = { code: x.code, name: x.name, faculty_id: f.id, level: x.level || 'S1' };
        if (i >= 0) out.programs[i] = { ...out.programs[i], ...rec }; else out.programs.push({ id: uid(), ...rec });
        break;
      }
      case 'students': {
        const p = prog(x.program_code);
        const i = out.students.findIndex((s) => s.nim === x.nim);
        const rec = { nim: x.nim, name: x.name, program_id: p.id, status: (x.status as 'active' | 'inactive') || 'active', entry_year: x.entry_year ? Number(x.entry_year) : null };
        if (i >= 0) out.students[i] = { ...out.students[i], ...rec }; else out.students.push({ id: uid(), ...rec });
        break;
      }
      case 'lecturers': {
        const p = prog(x.program_code);
        const i = out.lecturers.findIndex((l) => l.nidn === x.nidn);
        const rec = { nidn: x.nidn, name: x.name, program_id: p.id };
        if (i >= 0) out.lecturers[i] = { ...out.lecturers[i], ...rec }; else out.lecturers.push({ id: uid(), ...rec });
        break;
      }
      case 'accreditations': {
        const p = prog(x.program_code);
        const i = out.accreditations.findIndex((a) => a.program_id === p.id && a.agency === x.agency && a.rank === x.rank && (a.start_date ?? '') === x.start_date);
        const rec = { program_id: p.id, agency: x.agency, rank: x.rank, start_date: x.start_date || null, end_date: x.end_date || null, sk_number: x.sk_number, renewal_status: (x.renewal_status || 'none') as RenewalStatus };
        if (i >= 0) out.accreditations[i] = { ...out.accreditations[i], ...rec }; else out.accreditations.push({ id: uid(), ...rec });
        break;
      }
    }
  }
  return out;
}
