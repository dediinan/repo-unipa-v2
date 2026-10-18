export type Role = 'admin' | 'pimpinan' | 'dekan' | 'kaprodi' | 'dosen';

export interface Faculty { id: string; code: string; name: string }
export interface Program { id: string; code: string; name: string; faculty_id: string; level: string }
export interface Student { id: string; nim: string; name: string; program_id: string; status: 'active' | 'inactive'; entry_year: number | null }
export interface Lecturer { id: string; nidn: string; name: string; program_id: string }

export type RenewalStatus = 'none' | 'preparing' | 'submitted' | 'visited' | 'decided';
export const RENEWAL_STATUSES: RenewalStatus[] = ['none', 'preparing', 'submitted', 'visited', 'decided'];

export interface Accreditation {
  id: string;
  program_id: string;
  agency: string;
  rank: string;
  start_date: string | null; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD
  sk_number: string;
  renewal_status: RenewalStatus;
}

export interface DocumentRec {
  id: string;
  name: string;
  doc_type: string;
  program_id: string;
  accreditation_id: string | null;
  uploaded_at: string;
  uploaded_by: string;
  size: number;
  mime: string;
  blob?: Blob | null; // hanya mode demo
  storage_path?: string; // produksi: objek di bucket privat
}

export type DatasetKey = 'faculties' | 'programs' | 'students' | 'lecturers' | 'accreditations';

export interface ImportErrorRec { row: number; column: string; message: string; severity: 'error' | 'warning' }
export interface ImportJob {
  id: string;
  file_name: string;
  dataset: DatasetKey;
  uploaded_by: string;
  created_at: string;
  status: 'success' | 'failed' | 'cancelled';
  rows_read: number;
  rows_ok: number;
  rows_rejected: number;
  rows_added: number;
  rows_updated: number;
  rows_unchanged: number;
  errors: ImportErrorRec[];
  failure_reason?: string;
}

export interface AuditLog { id: string; at: string; actor: string; action: string; entity: string; entity_id?: string; detail: string }

export interface AppUser {
  id: string; name: string; email: string; role: Role;
  faculty_id: string | null; program_id: string | null; active: boolean;
}
/** Baris daftar pengguna: akun baru bisa belum punya peran (role null = tanpa akses). */
/** Pendaftaran pengguna yang menunggu akun login dibuat; otomatis berlaku saat akun dengan surel itu muncul. */
export interface UserInvite { id: string; email: string; name: string; role: Role; faculty_id: string | null; program_id: string | null }
export type UserRow = Omit<AppUser, 'role'> & { role: Role | null };

export type ValidityStatus = 'active' | 'expiring' | 'expired' | 'incomplete';
