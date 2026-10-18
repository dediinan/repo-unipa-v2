import { createContext, useContext } from 'react';
import type { Accreditation, AppUser, AuditLog, DatasetKey, DocumentRec, ImportJob, RenewalStatus, Role, UserRow } from './types';
import type { DemoState } from './demoData';
import type { Scope } from './permissions';
import type { ValidationResult, ImportContext } from './importer';

export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export interface Full extends Omit<DemoState, 'users'> {
  users: UserRow[]; documents: DocumentRec[]; importJobs: ImportJob[]; audit: AuditLog[];
}
export interface DocMeta { name: string; doc_type: string; program_id: string; accreditation_id: string | null }
export type AccPatch = Partial<Pick<Accreditation, 'agency' | 'rank' | 'start_date' | 'end_date' | 'sk_number' | 'renewal_status'>>;
export interface NewUser { email: string; name: string; password: string; confirm: string; role: Role; faculty_id: string | null; program_id: string | null }
export type NoAccess = null | 'norole' | 'inactive';

/** Kontrak data tunggal untuk mode demo (memori) dan produksi (Supabase). Semua aksi bersifat async. */
export interface Ctx {
  isDemo: boolean;
  today: string;
  loading: boolean;
  loadError: string | null;
  noAccess: NoAccess;
  authAvailable: boolean;
  authEmail: string | null;
  recovery: boolean;
  data: Full;
  user: AppUser | null;
  scope: Scope | null;
  importContext: () => ImportContext;
  reload: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  sendReset: (email: string) => Promise<string | null>;
  setNewPassword: (password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  commitImport: (dataset: DatasetKey, v: ValidationResult, fileName: string, idempotencyKey: string) => Promise<ImportJob>;
  updateAccreditation: (id: string, patch: AccPatch) => Promise<void>;
  addDocument: (meta: DocMeta, file: File) => Promise<void>;
  openDocument: (d: DocumentRec, mode: 'open' | 'download') => Promise<void>;
  setUserRole: (userId: string, role: Role, scope: { faculty_id: string | null; program_id: string | null }) => Promise<void>;
  setUserActive: (userId: string, active: boolean) => Promise<void>;
  /** Membuat akun login beserta kata sandi dan peran. Surel tidak boleh terdaftar dua kali (terutama pada peran yang sama). */
  addUser: (u: NewUser) => Promise<void>;
  logAudit: (action: string, entity: string, detail: string) => Promise<void>;
  upsertRecord: (dataset: DatasetKey, values: Record<string, string>, originalKey?: string) => Promise<{ ok: true } | { ok: false; errors: string[] }>;
}

export const StoreCtx = createContext<Ctx | null>(null);
export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('Store provider missing');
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

export const EMPTY_FULL: Full = { faculties: [], programs: [], students: [], lecturers: [], accreditations: [], users: [], documents: [], importJobs: [], audit: [] };

export const PASSWORD_MIN = 8;
/** Validasi penambahan pengguna (dipakai mode demo dan produksi). Mengembalikan pesan galat atau null. */
export function checkNewUser(u: NewUser, existing: UserRow[], roleLabel: (r: Role) => string): string | null {
  const email = u.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Surel tidak valid.';
  if (u.password.length < PASSWORD_MIN) return `Kata sandi minimal ${PASSWORD_MIN} karakter.`;
  if (u.password !== u.confirm) return 'Konfirmasi kata sandi tidak sama.';
  if (u.role === 'dekan' && !u.faculty_id) return 'Pilih fakultas untuk peran Dekan.';
  if ((u.role === 'kaprodi' || u.role === 'dosen') && !u.program_id) return 'Pilih program studi untuk peran ini.';
  const dup = existing.find((x) => x.email.trim().toLowerCase() === email);
  if (dup) {
    if (dup.role === u.role) return `Surel ${email} sudah terdaftar dengan peran yang sama (${roleLabel(u.role)}). Tidak boleh ganda.`;
    return dup.role ? `Surel ${email} sudah terdaftar dengan peran ${roleLabel(dup.role)}. Gunakan tombol Ubah peran.` : `Surel ${email} sudah memiliki akun tanpa peran. Gunakan tombol Ubah peran.`;
  }
  return null;
}

/** Kolom kunci tiap dataset (dipakai untuk ubah kode/NIM/NIDN). */
export const KEY_FIELD: Record<'faculties' | 'programs' | 'students' | 'lecturers', string> = { faculties: 'code', programs: 'code', students: 'nim', lecturers: 'nidn' };
export const KEY_LABEL: Record<'faculties' | 'programs' | 'students' | 'lecturers', string> = { faculties: 'Kode fakultas', programs: 'Kode program studi', students: 'NIM', lecturers: 'NIDN' };
