import type { Accreditation, AppUser, AuditLog, DocumentRec, Faculty, ImportErrorRec, ImportJob, Lecturer, Program, RenewalStatus, Role, Student, UserRow } from './types';

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? '' : String(v));

export const mapFaculty = (r: Row): Faculty => ({ id: s(r.id), code: s(r.code), name: s(r.name) });
export const mapProgram = (r: Row): Program => ({ id: s(r.id), code: s(r.code), name: s(r.name), faculty_id: s(r.faculty_id), level: s(r.level) });
export const mapStudent = (r: Row): Student => ({ id: s(r.id), nim: s(r.nim), name: s(r.full_name), program_id: s(r.program_id), status: r.status === 'inactive' ? 'inactive' : 'active', entry_year: r.entry_year == null ? null : Number(r.entry_year) });
export const mapLecturer = (r: Row): Lecturer => ({ id: s(r.id), nidn: s(r.nidn), name: s(r.full_name), program_id: s(r.program_id) });
export const mapAccreditation = (r: Row): Accreditation => ({
  id: s(r.id), program_id: s(r.program_id), agency: s(r.agency), rank: s(r.rank),
  start_date: r.start_date ? s(r.start_date).slice(0, 10) : null, end_date: r.end_date ? s(r.end_date).slice(0, 10) : null,
  sk_number: s(r.sk_number), renewal_status: (s(r.renewal_status) || 'none') as RenewalStatus,
});
export const mapDocument = (r: Row): DocumentRec => ({
  id: s(r.id), name: s(r.name), doc_type: s(r.doc_type), program_id: s(r.program_id), accreditation_id: r.accreditation_id ? s(r.accreditation_id) : null,
  uploaded_at: s(r.created_at), uploaded_by: s(r.uploaded_by_name), size: Number(r.size_bytes ?? 0), mime: s(r.mime), storage_path: s(r.storage_path),
});
export const mapImportError = (r: Row): ImportErrorRec => ({ row: Number(r.row_number), column: s(r.column_name), message: s(r.message), severity: r.severity === 'warning' ? 'warning' : 'error' });
export const mapImportJob = (r: Row, errors: ImportErrorRec[]): ImportJob => ({
  id: s(r.id), file_name: s(r.file_name), dataset: s(r.dataset) as ImportJob['dataset'], uploaded_by: s(r.uploaded_by_name), created_at: s(r.created_at),
  status: (s(r.status) as ImportJob['status']), rows_read: Number(r.rows_read ?? 0), rows_ok: Number(r.rows_ok ?? 0), rows_rejected: Number(r.rows_rejected ?? 0),
  rows_added: Number(r.rows_added ?? 0), rows_updated: Number(r.rows_updated ?? 0), rows_unchanged: Number(r.rows_unchanged ?? 0), errors,
  failure_reason: r.failure_reason ? s(r.failure_reason) : undefined,
});
export function mapUsers(profiles: Row[], roles: Row[]): UserRow[] {
  const byUser = new Map(roles.map((x) => [s(x.user_id), x]));
  return profiles.map((p) => {
    const r = byUser.get(s(p.id));
    return { id: s(p.id), name: s(p.full_name) || s(p.email), email: s(p.email), active: p.active !== false, role: (r ? s(r.role) : null) as Role | null, faculty_id: r?.faculty_id ? s(r.faculty_id) : null, program_id: r?.program_id ? s(r.program_id) : null };
  });
}
export function toAppUser(u: UserRow): AppUser | null { return u.role ? ({ ...u, role: u.role }) : null; }

const IGNORED = new Set(['updated_at', 'created_at']);
/** Ringkas jsonb audit_logs.detail menjadi teks yang dapat dibaca (tanpa menampilkan seluruh baris untuk tabel sensitif). */
export function summarizeAudit(action: string, detail: unknown): string {
  const d = (detail ?? {}) as { old?: Row; new?: Row; [k: string]: unknown };
  if (action === 'update' && d.old && d.new) {
    const ch = Object.keys(d.new).filter((k) => !IGNORED.has(k) && JSON.stringify(d.old![k]) !== JSON.stringify(d.new![k]))
      .map((k) => `${k}: "${s(d.old![k])}" → "${s(d.new![k])}"`);
    return ch.join('; ') || '(tanpa perubahan nilai)';
  }
  if (action === 'insert' && d.new) return Object.entries(d.new).filter(([k]) => !IGNORED.has(k) && k !== 'id').map(([k, v]) => `${k}=${s(v)}`).slice(0, 8).join(', ');
  if (action === 'delete' && d.old) return Object.entries(d.old).filter(([k]) => !IGNORED.has(k) && k !== 'id').map(([k, v]) => `${k}=${s(v)}`).slice(0, 8).join(', ');
  const txt = JSON.stringify(detail ?? {});
  return txt === '{}' ? '' : txt;
}
export function mapAudit(r: Row, names: Map<string, string>): AuditLog {
  return { id: s(r.id), at: s(r.at), actor: names.get(s(r.actor_id)) ?? (r.actor_id ? s(r.actor_id).slice(0, 8) : 'sistem'), action: s(r.action), entity: s(r.entity), entity_id: r.entity_id ? s(r.entity_id) : undefined, detail: summarizeAudit(s(r.action), r.detail) };
}

/** Pesan galat yang ramah tanpa membocorkan detail internal. */
export function friendlyError(e: unknown): string {
  const err = e as { code?: string; message?: string; details?: string } | null;
  const code = err?.code;
  const msg = err?.message ?? String(e);
  if (code === '42501' || /row-level security|permission denied|tidak berwenang/i.test(msg)) return 'Tidak berwenang melakukan tindakan ini.';
  if (code === '23505') return 'Data duplikat: nilai unik tersebut sudah ada.';
  if (code === '23503') return 'Rujukan tidak valid atau data masih dipakai oleh data lain.';
  if (code === '23514') return 'Nilai melanggar aturan data (mis. peran memerlukan fakultas/prodi, atau tanggal akhir sebelum mulai).';
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.';
  return msg;
}
