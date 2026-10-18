import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from './supabaseClient';
import { EMPTY_FULL, StoreCtx, uid, type Ctx, type Full, type NoAccess } from './store';
import { friendlyError, mapAccreditation, mapAudit, mapDocument, mapFaculty, mapImportError, mapImportJob, mapLecturer, mapProgram, mapStudent, mapUsers } from './dbMapping';
import { todayJayapura } from './accreditation';
import { scopeOf } from './permissions';
import { DATASETS, validateRows, type ImportContext } from './importer';
import { safeFileName } from './files';
import type { AppUser, ImportJob, Role } from './types';

type Row = Record<string, unknown>;
const PAGE = 1000;
const DOC_BUCKET = 'accreditation-docs';
const isNetwork = (e: unknown) => /failed to fetch|networkerror|load failed|fetch failed|AuthRetryableFetchError/i.test(`${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? ''}`);

/** Supabase membatasi 1000 baris per permintaan: ambil semua halaman dengan urutan stabil. */
export async function fetchAll(client: SupabaseClient, table: string, select: string, order = 'id'): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from(table).select(select).order(order).range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as Row[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

interface State { loading: boolean; loadError: string | null; noAccess: NoAccess; user: AppUser | null; data: Full }
const INITIAL: State = { loading: false, loadError: null, noAccess: null, user: null, data: EMPTY_FULL };

/** MODE PRODUKSI: autentikasi Supabase Auth; seluruh data dibaca/ditulis lewat RLS dan RPC. client=null → belum dikonfigurasi. */
export function SupabaseProvider({ children, client: injected, today: todayOverride }: { children: ReactNode; client?: SupabaseClient | null; today?: string }) {
  const client = injected === undefined ? getSupabase() : injected;
  const today = todayOverride ?? todayJayapura();
  const [booting, setBooting] = useState(Boolean(client));
  const [session, setSession] = useState<Session | null>(null);
  const [recovery, setRecovery] = useState(false);
  const [st, setSt] = useState<State>(INITIAL);
  const seq = useRef(0);
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!client) return;
    let alive = true;
    void client.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setBooting(false); } }).catch(() => { if (alive) setBooting(false); });
    const { data: sub } = client.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [client]);

  const load = useCallback(async (silent = false) => {
    if (!client || !userId) return;
    const mine = ++seq.current;
    if (!silent) setSt((s) => ({ ...s, loading: true, loadError: null }));
    try {
      const [prof, role] = await Promise.all([
        client.from('profiles').select('id,full_name,email,active').eq('id', userId).maybeSingle(),
        client.from('user_roles').select('role,faculty_id,program_id').eq('user_id', userId).maybeSingle(),
      ]);
      if (prof.error) throw prof.error;
      if (role.error) throw role.error;
      if (mine !== seq.current) return;
      const p = prof.data as Row | null; const r = role.data as Row | null;
      if (!p || p.active === false) { setSt({ ...INITIAL, noAccess: 'inactive' }); return; }
      if (!r) { setSt({ ...INITIAL, noAccess: 'norole' }); return; }
      const user: AppUser = { id: userId, name: String(p.full_name || p.email), email: String(p.email), role: r.role as Role, faculty_id: (r.faculty_id as string) ?? null, program_id: (r.program_id as string) ?? null, active: true };
      const [facs, progs, studs, lecs, accs, docs] = await Promise.all([
        fetchAll(client, 'faculties', 'id,code,name'), fetchAll(client, 'programs', 'id,code,name,faculty_id,level'),
        fetchAll(client, 'students', 'id,nim,full_name,program_id,status,entry_year'), fetchAll(client, 'lecturers', 'id,nidn,full_name,program_id'),
        fetchAll(client, 'accreditations', 'id,program_id,agency,rank,start_date,end_date,sk_number,renewal_status'),
        fetchAll(client, 'documents', 'id,name,doc_type,program_id,accreditation_id,storage_path,mime,size_bytes,created_at,uploaded_by_name', 'created_at'),
      ]);
      const data: Full = { ...EMPTY_FULL, faculties: facs.map(mapFaculty), programs: progs.map(mapProgram), students: studs.map(mapStudent), lecturers: lecs.map(mapLecturer), accreditations: accs.map(mapAccreditation), documents: docs.map(mapDocument).reverse() };
      if (user.role === 'admin') {
        const [profs, roles] = await Promise.all([fetchAll(client, 'profiles', 'id,full_name,email,active', 'email'), fetchAll(client, 'user_roles', 'user_id,role,faculty_id,program_id', 'user_id')]);
        data.users = mapUsers(profs, roles);
        const inv = await client.from('user_invites').select('id,email,full_name,role,faculty_id,program_id').order('email');
        if (inv.error) throw inv.error;
        data.invites = ((inv.data ?? []) as Row[]).map((x) => ({ id: String(x.id), email: String(x.email), name: String(x.full_name ?? ''), role: x.role as Role, faculty_id: (x.faculty_id as string) ?? null, program_id: (x.program_id as string) ?? null }));
        const names = new Map(profs.map((x) => [String(x.id), String(x.full_name || x.email)]));
        const jobsRes = await client.from('import_jobs').select('*').order('created_at', { ascending: false }).limit(100);
        if (jobsRes.error) throw jobsRes.error;
        const jobs = (jobsRes.data ?? []) as Row[];
        const errsByJob = new Map<string, Row[]>();
        if (jobs.length) {
          const er = await client.from('import_errors').select('*').in('job_id', jobs.map((j) => String(j.id))).order('id').limit(5000);
          if (er.error) throw er.error;
          for (const e of (er.data ?? []) as Row[]) { const k = String(e.job_id); errsByJob.set(k, [...(errsByJob.get(k) ?? []), e]); }
        }
        data.importJobs = jobs.map((j) => mapImportJob(j, (errsByJob.get(String(j.id)) ?? []).map(mapImportError)));
        const al = await client.from('audit_logs').select('*').order('at', { ascending: false }).limit(300);
        if (al.error) throw al.error;
        data.audit = ((al.data ?? []) as Row[]).map((a) => mapAudit(a, names));
      }
      if (mine !== seq.current) return;
      setSt({ loading: false, loadError: null, noAccess: null, user, data });
    } catch (e) {
      if (mine !== seq.current) return;
      setSt((s) => ({ ...s, loading: false, loadError: friendlyError(e) }));
    }
  }, [client, userId]);

  useEffect(() => {
    if (!client) return;
    if (!userId) { seq.current++; setSt(INITIAL); return; }
    void load();
  }, [client, userId, load]);

  const { user, data } = st;
  const scope = useMemo(() => (user ? scopeOf(user) : null), [user]);
  const need = (): { c: SupabaseClient; u: AppUser } => { if (!client || !user) throw new Error('Sesi tidak valid. Silakan masuk kembali.'); return { c: client, u: user }; };
  const needAdmin = () => { const x = need(); if (x.u.role !== 'admin') throw new Error('Tidak berwenang.'); return x; };
  const reload = useCallback(() => load(true), [load]);

  const signIn: Ctx['signIn'] = async (email, password) => {
    if (!client) return 'Supabase belum dikonfigurasi.';
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return null;
    if (isNetwork(error)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.';
    return 'Surel atau kata sandi salah, atau akun belum aktif.'; // sengaja generik: tidak membocorkan apakah surel terdaftar
  };
  const sendReset: Ctx['sendReset'] = async (email) => {
    if (!client) return 'Supabase belum dikonfigurasi.';
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/atur-ulang-sandi` });
    if (!error) return null; // Supabase menjawab sukses sama untuk surel terdaftar/tidak (tidak membocorkan keberadaan akun)
    // Catatan: respons 429 dari gerbang Supabase kadang tanpa header CORS, sehingga browser melaporkannya sebagai "gagal terhubung".
    if (isNetwork(error)) return 'Tidak dapat terhubung ke server, atau batas pengiriman surel tercapai. Periksa koneksi internet Anda, tunggu beberapa menit, lalu coba lagi satu kali.';
    const e = error as { status?: number; code?: string; message?: string };
    if (e.status === 429 || e.code === 'over_email_send_rate_limit' || /rate limit|too many|security purposes/i.test(e.message ?? '')) return 'Terlalu banyak permintaan surel. Tunggu beberapa menit lalu coba lagi.';
    return `Surel tidak dapat dikirim saat ini (${e.message ?? 'galat tidak diketahui'}). Periksa pengaturan surel (SMTP) di Supabase atau hubungi Admin.`; // galat server tidak bergantung pada ada/tidaknya akun
  };
  const setNewPassword: Ctx['setNewPassword'] = async (password) => {
    if (!client) return 'Supabase belum dikonfigurasi.';
    const { error } = await client.auth.updateUser({ password });
    if (error) return isNetwork(error) ? 'Tidak dapat terhubung ke server.' : error.message;
    setRecovery(false);
    return null;
  };
  const logout: Ctx['logout'] = async () => { if (client) await client.auth.signOut(); seq.current++; setSt(INITIAL); setRecovery(false); };

  const importContext = (): ImportContext => ({
    faculties: data.faculties, programs: data.programs, students: data.students, lecturers: data.lecturers, accreditations: data.accreditations,
    scope: scope ?? { all: false, facultyId: null, programId: null },
  });

  const commitImport: Ctx['commitImport'] = async (dataset, v, fileName, key) => {
    const { c, u } = needAdmin();
    const rows = v.rows.filter((r) => r.state !== 'invalid').map((r) => r.values);
    const args = { p_idempotency_key: key, p_dataset: dataset, p_file_name: fileName, p_rows: rows, p_rows_read: v.summary.read, p_rows_rejected: v.summary.invalid, p_errors: v.errors.slice(0, 5000) };
    const { data: res, error } = await c.rpc('commit_import', args);
    if (error) {
      // Jaringan putus: hasil TIDAK diketahui → lempar agar UI menawarkan coba lagi dengan kunci yang sama (aman, idempoten).
      if (isNetwork(error)) throw new Error(friendlyError(error));
      // Ditolak server: transaksi sudah dibatalkan seluruhnya. Catat kegagalan secara akurat.
      const reason = friendlyError(error);
      await c.rpc('record_failed_import', { p_dataset: dataset, p_file_name: fileName, p_rows_read: v.summary.read, p_rows_rejected: v.summary.invalid, p_reason: reason, p_errors: v.errors.slice(0, 5000) });
      void load(true);
      return { id: uid(), file_name: fileName, dataset, uploaded_by: u.name, created_at: new Date().toISOString(), status: 'failed', rows_read: v.summary.read, rows_ok: 0, rows_rejected: v.summary.invalid, rows_added: 0, rows_updated: 0, rows_unchanged: 0, errors: v.errors, failure_reason: reason };
    }
    const r = res as { job_id: string; added: number; updated: number; unchanged: number };
    await load(true);
    const job: ImportJob = { id: r.job_id, file_name: fileName, dataset, uploaded_by: u.name, created_at: new Date().toISOString(), status: 'success', rows_read: v.summary.read, rows_ok: r.added + r.updated + r.unchanged, rows_rejected: v.summary.invalid, rows_added: r.added, rows_updated: r.updated, rows_unchanged: r.unchanged, errors: v.errors };
    return job;
  };

  const updateAccreditation: Ctx['updateAccreditation'] = async (id, patch) => {
    const { c } = needAdmin();
    const { data: rows, error } = await c.from('accreditations').update(patch).eq('id', id).select('id');
    if (error) throw new Error(friendlyError(error));
    if (!rows?.length) throw new Error('Tidak ada baris yang berubah (tidak berwenang atau data sudah dihapus).');
    await load(true);
  };

  const addDocument: Ctx['addDocument'] = async (meta, file) => {
    const { c, u } = need();
    if (!['admin', 'kaprodi'].includes(u.role)) throw new Error('Tidak berwenang.');
    const path = `${meta.program_id}/${uid()}-${safeFileName(file.name).replace(/\s+/g, '_')}`;
    const up = await c.storage.from(DOC_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) throw new Error(friendlyError(up.error));
    const ins = await c.from('documents').insert({ program_id: meta.program_id, accreditation_id: meta.accreditation_id, name: meta.name, doc_type: meta.doc_type, storage_path: path, mime: file.type, size_bytes: file.size, uploaded_by: u.id });
    if (ins.error) {
      await c.storage.from(DOC_BUCKET).remove([path]); // jangan tinggalkan berkas yatim
      throw new Error(friendlyError(ins.error));
    }
    await load(true);
  };

  const openDocument: Ctx['openDocument'] = async (d, mode) => {
    const { c } = need();
    if (!d.storage_path) throw new Error('Berkas tidak tersedia.');
    // Signed URL berumur pendek (60 dtk); pembuatannya sendiri dicek RLS storage sehingga pengguna tak berizin ditolak.
    const { data: s, error } = await c.storage.from(DOC_BUCKET).createSignedUrl(d.storage_path, 60, mode === 'download' ? { download: d.name } : undefined);
    if (error || !s?.signedUrl) throw new Error('Akses ke dokumen ini ditolak.');
    if (mode === 'open') window.open(s.signedUrl, '_blank', 'noopener');
    else { const a = document.createElement('a'); a.href = s.signedUrl; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
  };

  const setUserRole: Ctx['setUserRole'] = async (id, role, sc) => {
    const { c, u } = needAdmin();
    if (u.id === id) throw new Error('Tidak dapat mengubah peran sendiri.');
    if (role === 'dekan' && !sc.faculty_id) throw new Error('Pilih fakultas untuk peran Dekan.');
    if ((role === 'kaprodi' || role === 'dosen') && !sc.program_id) throw new Error('Pilih program studi untuk peran ini.');
    const { data: rows, error } = await c.from('user_roles').upsert({ user_id: id, role, faculty_id: role === 'dekan' ? sc.faculty_id : null, program_id: role === 'kaprodi' || role === 'dosen' ? sc.program_id : null }, { onConflict: 'user_id' }).select('user_id');
    if (error) throw new Error(friendlyError(error));
    if (!rows?.length) throw new Error('Perubahan peran tidak tersimpan.');
    await load(true);
  };
  const setUserActive: Ctx['setUserActive'] = async (id, active) => {
    const { c, u } = needAdmin();
    if (u.id === id) throw new Error('Tidak dapat mengubah akun sendiri.');
    const { data: rows, error } = await c.from('profiles').update({ active }).eq('id', id).select('id');
    if (error) throw new Error(friendlyError(error));
    if (!rows?.length) throw new Error('Perubahan status akun tidak tersimpan.');
    await load(true);
  };

  const addUser: Ctx['addUser'] = async (nu) => {
    const { c, u } = needAdmin();
    const email = nu.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Surel tidak valid.');
    if (nu.role === 'dekan' && !nu.faculty_id) throw new Error('Pilih fakultas untuk peran Dekan.');
    if ((nu.role === 'kaprodi' || nu.role === 'dosen') && !nu.program_id) throw new Error('Pilih program studi untuk peran ini.');
    if (email === u.email.toLowerCase()) throw new Error('Tidak dapat mengubah peran sendiri.');
    const { data: res, error } = await c.rpc('admin_add_user', { p_email: email, p_name: nu.name.trim(), p_role: nu.role, p_faculty: nu.role === 'dekan' ? nu.faculty_id : null, p_program: nu.role === 'kaprodi' || nu.role === 'dosen' ? nu.program_id : null });
    if (error) throw new Error(friendlyError(error));
    if (res !== 'assigned' && res !== 'pending') throw new Error('Penambahan pengguna tidak tersimpan.');
    await load(true);
    return res;
  };
  const removeInvite: Ctx['removeInvite'] = async (id) => {
    const { c } = needAdmin();
    const { data: rows, error } = await c.from('user_invites').delete().eq('id', id).select('id');
    if (error) throw new Error(friendlyError(error));
    if (!rows?.length) throw new Error('Pendaftaran tidak ditemukan atau tidak dapat dihapus.');
    await load(true);
  };

  const logAudit: Ctx['logAudit'] = async (action, entity, detail) => {
    if (!client || !user || action !== 'export') return; // aksi lain dicatat otomatis oleh trigger database
    const { error } = await client.rpc('log_export', { p_dataset: entity, p_detail: { detail } });
    if (error) throw new Error(friendlyError(error));
  };

  const upsertRecord: Ctx['upsertRecord'] = async (dataset, values) => {
    if (!client || !user || user.role !== 'admin') return { ok: false, errors: ['Tidak berwenang.'] };
    if (dataset === 'accreditations') return { ok: false, errors: ['Gunakan impor atau koreksi pada halaman Monitoring Akreditasi.'] };
    const cols = DATASETS[dataset].columns;
    const v = validateRows(dataset, [cols.map((c) => values[c.key] ?? '')], Object.fromEntries(cols.map((c, i) => [c.key, i])), importContext());
    const errs = v.errors.filter((e) => e.severity === 'error').map((e) => `${e.column}: ${e.message}`);
    if (errs.length) return { ok: false, errors: errs };
    const x = v.rows[0].values;
    const progId = () => data.programs.find((p) => p.code === x.program_code)?.id;
    let res;
    if (dataset === 'faculties') res = await client.from('faculties').upsert({ code: x.code, name: x.name }, { onConflict: 'code' }).select('id');
    else if (dataset === 'programs') res = await client.from('programs').upsert({ code: x.code, name: x.name, faculty_id: data.faculties.find((f) => f.code === x.faculty_code)?.id, level: x.level || 'S1' }, { onConflict: 'code' }).select('id');
    else if (dataset === 'students') res = await client.from('students').upsert({ nim: x.nim, full_name: x.name, program_id: progId(), status: x.status || 'active', entry_year: x.entry_year ? Number(x.entry_year) : null }, { onConflict: 'nim' }).select('id');
    else res = await client.from('lecturers').upsert({ nidn: x.nidn, full_name: x.name, program_id: progId() }, { onConflict: 'nidn' }).select('id');
    if (res.error) return { ok: false, errors: [friendlyError(res.error)] };
    if (!res.data?.length) return { ok: false, errors: ['Data tidak tersimpan (tidak berwenang).'] };
    await load(true);
    return { ok: true };
  };

  const value: Ctx = {
    isDemo: false, today, loading: booting || st.loading || Boolean(userId && !st.user && !st.noAccess && !st.loadError), loadError: st.loadError, noAccess: st.noAccess,
    authAvailable: Boolean(client), authEmail: session?.user?.email ?? null, recovery,
    data, user, scope, importContext, reload, signIn, sendReset, setNewPassword, logout,
    commitImport, updateAccreditation, addDocument, openDocument, setUserRole, setUserActive, addUser, removeInvite, logAudit, upsertRecord,
  };
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
