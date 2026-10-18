import { createContext, useContext } from 'react';
import type { Accreditation, AppUser, AuditLog, DatasetKey, DocumentRec, ImportJob, RenewalStatus, Role, UserInvite, UserRow } from './types';
import type { DemoState } from './demoData';
import type { Scope } from './permissions';
import type { ValidationResult, ImportContext } from './importer';

export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export interface Full extends Omit<DemoState, 'users'> {
  users: UserRow[]; invites: UserInvite[]; documents: DocumentRec[]; importJobs: ImportJob[]; audit: AuditLog[];
}
export interface DocMeta { name: string; doc_type: string; program_id: string; accreditation_id: string | null }
export type AccPatch = Partial<Pick<Accreditation, 'agency' | 'rank' | 'start_date' | 'end_date' | 'sk_number' | 'renewal_status'>>;
export interface NewUser { email: string; name: string; role: Role; faculty_id: string | null; program_id: string | null }
/** assigned = akun sudah ada, peran langsung berlaku; pending = menunggu akun login dibuat. */
export type AddUserResult = 'assigned' | 'pending';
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
  addUser: (u: NewUser) => Promise<AddUserResult>;
  removeInvite: (inviteId: string) => Promise<void>;
  logAudit: (action: string, entity: string, detail: string) => Promise<void>;
  upsertRecord: (dataset: DatasetKey, values: Record<string, string>) => Promise<{ ok: true } | { ok: false; errors: string[] }>;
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

export const EMPTY_FULL: Full = { faculties: [], programs: [], students: [], lecturers: [], accreditations: [], users: [], invites: [], documents: [], importJobs: [], audit: [] };
