import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppUser, DocumentRec, ImportErrorRec, ImportJob, UserRow } from './types';
import { buildDemoState } from './demoData';
import { todayJayapura } from './accreditation';
import { scopeOf, programInScope } from './permissions';
import { DATASETS, validateRows, type ImportContext } from './importer';
import { useMode, readDemoUser } from './mode';
import { KEY_LABEL, StoreCtx, applyRows, uid, type AccPatch, checkNewUser, type Ctx, type Full } from './store';

const NO_AUTH = async () => 'Autentikasi produksi tidak tersedia pada mode demo.';

/** MODE DEMO: seluruh data fiktif di memori browser. Tidak pernah terhubung ke data produksi. */
export default function DemoProvider({ children, today: todayOverride }: { children: ReactNode; today?: string }) {
  const { leaveDemo } = useMode();
  const today = todayOverride ?? todayJayapura();
  const [data, setData] = useState<Full>(() => ({ ...buildDemoState(today), documents: [], importJobs: [], audit: [] }));
  const [userId, setUserId] = useState<string | null>(() => readDemoUser());
  const applied = useRef(new Map<string, ImportJob>());

  const user = useMemo(() => { const u = data.users.find((x) => x.id === userId && x.active && x.role); return u && u.role ? ({ ...u, role: u.role } as AppUser) : null; }, [data.users, userId]);
  const scope = useMemo(() => (user ? scopeOf(user) : null), [user]);

  const audit = useCallback((d: Full, actor: string, action: string, entity: string, detail: string, entityId?: string): Full => ({
    ...d, audit: [{ id: uid(), at: new Date().toISOString(), actor, action, entity, entity_id: entityId, detail }, ...d.audit].slice(0, 500),
  }), []);
  const mutate = (fn: (d: Full) => Full) => setData((d) => fn(d));

  const importContext = (): ImportContext => ({
    faculties: data.faculties, programs: data.programs, students: data.students, lecturers: data.lecturers, accreditations: data.accreditations,
    scope: scope ?? { all: false, facultyId: null, programId: null },
  });
  const needAdmin = () => { if (!user || user.role !== 'admin') throw new Error('Tidak berwenang.'); return user; };

  const commitImport: Ctx['commitImport'] = async (dataset, v, fileName, key) => {
    const admin = needAdmin();
    const prev = applied.current.get(key);
    if (prev) return prev; // idempoten: retry dengan kunci sama tidak menggandakan data
    const errors: ImportErrorRec[] = v.errors;
    const base = { id: uid(), file_name: fileName, dataset, uploaded_by: admin.name, created_at: new Date().toISOString(), rows_read: v.summary.read, rows_ok: v.summary.valid, rows_rejected: v.summary.invalid, rows_added: 0, rows_updated: 0, rows_unchanged: v.summary.unchanged, errors };
    try {
      const next = applyRows(data, dataset, v); // atomik: dihitung pada salinan
      const job: ImportJob = { ...base, status: 'success', rows_added: v.summary.added, rows_updated: v.summary.updated };
      applied.current.set(key, job);
      mutate((d) => audit({ ...next, importJobs: [job, ...d.importJobs], documents: d.documents, audit: d.audit, users: d.users }, admin.name, 'import', dataset, `${fileName}: +${job.rows_added} ~${job.rows_updated}`));
      return job;
    } catch (e) {
      const job: ImportJob = { ...base, status: 'failed', rows_ok: 0, failure_reason: e instanceof Error ? e.message : String(e) };
      mutate((d) => audit({ ...d, importJobs: [job, ...d.importJobs] }, admin.name, 'import_failed', dataset, `${fileName}: ${job.failure_reason}`));
      return job;
    }
  };

  const updateAccreditation: Ctx['updateAccreditation'] = async (id, patch) => {
    const admin = needAdmin();
    mutate((d) => {
      const old = d.accreditations.find((a) => a.id === id);
      if (!old) return d;
      const changes = (Object.keys(patch) as (keyof AccPatch)[]).filter((k) => (old[k] ?? '') !== (patch[k] ?? '')).map((k) => `${k}: "${old[k] ?? ''}" → "${patch[k] ?? ''}"`);
      if (!changes.length) return d;
      return audit({ ...d, accreditations: d.accreditations.map((a) => (a.id === id ? { ...a, ...patch } : a)) }, admin.name, 'update', 'accreditations', changes.join('; '), id);
    });
  };

  const addDocument: Ctx['addDocument'] = async (meta, file) => {
    if (!user || !['admin', 'kaprodi'].includes(user.role)) throw new Error('Tidak berwenang.');
    const prog = data.programs.find((p) => p.id === meta.program_id);
    if (!prog || (user.role === 'kaprodi' && user.program_id !== prog.id)) throw new Error('Prodi di luar cakupan akses.');
    const doc: DocumentRec = { ...meta, id: uid(), uploaded_at: new Date().toISOString(), uploaded_by: user.name, size: file.size, mime: file.type, blob: file };
    mutate((d) => audit({ ...d, documents: [doc, ...d.documents] }, user.name, 'upload', 'documents', meta.name, doc.id));
  };
  const openDocument: Ctx['openDocument'] = async (d, mode) => {
    const p = data.programs.find((x) => x.id === d.program_id);
    if (!p || !scope || !programInScope(scope, p)) throw new Error('Akses ke dokumen ini ditolak.');
    if (!d.blob) throw new Error('Berkas tidak tersedia pada sesi ini.');
    const url = URL.createObjectURL(d.blob);
    if (mode === 'open') { window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000); return; }
    const a = document.createElement('a'); a.href = url; a.download = d.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const setUserRole: Ctx['setUserRole'] = async (id, role, sc) => {
    const admin = needAdmin();
    if (admin.id === id) throw new Error('Tidak dapat mengubah peran sendiri.');
    if (role === 'dekan' && !sc.faculty_id) throw new Error('Pilih fakultas untuk peran Dekan.');
    if ((role === 'kaprodi' || role === 'dosen') && !sc.program_id) throw new Error('Pilih program studi untuk peran ini.');
    mutate((d) => {
      const old = d.users.find((u) => u.id === id);
      if (!old) return d;
      const nu: UserRow = { ...old, role, faculty_id: role === 'dekan' ? sc.faculty_id : null, program_id: role === 'kaprodi' || role === 'dosen' ? sc.program_id : null };
      return audit({ ...d, users: d.users.map((u) => (u.id === id ? nu : u)) }, admin.name, 'role_change', 'user_roles', `${old.email}: ${old.role ?? '-'} → ${role}`, id);
    });
  };
  const setUserActive: Ctx['setUserActive'] = async (id, active) => {
    const admin = needAdmin();
    if (admin.id === id) throw new Error('Tidak dapat mengubah akun sendiri.');
    mutate((d) => {
      const old = d.users.find((u) => u.id === id);
      if (!old) return d;
      return audit({ ...d, users: d.users.map((u) => (u.id === id ? { ...u, active } : u)) }, admin.name, 'account_status', 'profiles', `${old.email}: active ${old.active} → ${active}`, id);
    });
  };
  const addUser: Ctx['addUser'] = async (u) => {
    const admin = needAdmin();
    const bad = checkNewUser(u, data.users, (r) => r);
    if (bad) throw new Error(bad);
    const email = u.email.trim().toLowerCase();
    const nu: UserRow = { id: uid(), name: u.name.trim() || email, email, role: u.role, faculty_id: u.role === 'dekan' ? u.faculty_id : null, program_id: u.role === 'kaprodi' || u.role === 'dosen' ? u.program_id : null, active: true };
    mutate((d) => audit({ ...d, users: [...d.users, nu] }, admin.name, 'create', 'users', `${email}: ${u.role}`, nu.id)); // kata sandi tidak disimpan pada mode uji
  };
  const logAudit: Ctx['logAudit'] = async (action, entity, detail) => { if (user) mutate((d) => audit(d, user.name, action, entity, detail)); };

  const upsertRecord: Ctx['upsertRecord'] = async (dataset, values, originalKey) => {
    if (!user || user.role !== 'admin') return { ok: false, errors: ['Tidak berwenang.'] };
    const cols = DATASETS[dataset].columns;
    const mapping = Object.fromEntries(cols.map((c, i) => [c.key, i]));
    const kf = dataset === 'students' ? 'nim' : dataset === 'lecturers' ? 'nidn' : 'code';
    const newKey = (values[kf] ?? '').trim();
    const rename = !!originalKey && originalKey !== newKey;
    // Ubah kode: tolak bila sudah dipakai; selain itu ganti kunci pada baris yang sama (bukan membuat baris baru).
    let base: Full = data;
    if (rename) {
      const lists = { faculties: data.faculties, programs: data.programs, students: data.students, lecturers: data.lecturers } as unknown as Record<string, Record<string, unknown>[]>;
      const list = lists[dataset];
      if (!list) return { ok: false, errors: ['Dataset ini tidak dapat diubah kodenya.'] };
      if (list.some((r) => r[kf] === newKey)) return { ok: false, errors: [`${KEY_LABEL[dataset as keyof typeof KEY_LABEL]} "${newKey}" sudah dipakai data lain.`] };
      if (!list.some((r) => r[kf] === originalKey)) return { ok: false, errors: ['Data asal tidak ditemukan.'] };
      base = { ...data, [dataset]: list.map((r) => (r[kf] === originalKey ? { ...r, [kf]: newKey } : r)) } as unknown as Full;
    }
    const ctx = rename ? { ...importContext(), faculties: base.faculties, programs: base.programs, students: base.students, lecturers: base.lecturers } : importContext();
    const v = validateRows(dataset, [cols.map((c) => values[c.key] ?? '')], mapping, ctx);
    const errs = v.errors.filter((e) => e.severity === 'error').map((e) => `${e.column}: ${e.message}`);
    if (errs.length) return { ok: false, errors: errs };
    try {
      const next = applyRows(base, dataset, v);
      const row = v.rows[0];
      mutate((d) => audit({ ...next, documents: d.documents, importJobs: d.importJobs, audit: d.audit, users: d.users }, user.name, row.state === 'new' ? 'create' : 'update', dataset, rename ? `${kf}: ${originalKey} → ${newKey}; ${JSON.stringify(row.values)}` : JSON.stringify(row.values)));
      return { ok: true };
    } catch (e) { return { ok: false, errors: [e instanceof Error ? e.message : String(e)] }; }
  };

  const logout = async () => { setUserId(null); leaveDemo(); };
  const value: Ctx = {
    isDemo: true, today, loading: false, loadError: null, noAccess: null, authAvailable: false, authEmail: null, recovery: false,
    data, user, scope, importContext, reload: async () => {}, signIn: NO_AUTH, sendReset: NO_AUTH, setNewPassword: NO_AUTH, logout,
    commitImport, updateAccreditation, addDocument, openDocument, setUserRole, setUserActive, addUser, logAudit, upsertRecord,
  };
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
