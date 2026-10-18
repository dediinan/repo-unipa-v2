import type { AppUser, Role } from './types';

export type PageKey =
  | 'dashboard' | 'accreditation' | 'academic' | 'import' | 'documents'
  | 'reports' | 'users' | 'history' | 'settings';

const PAGE_ACCESS: Record<PageKey, Role[]> = {
  dashboard: ['admin', 'pimpinan', 'dekan', 'kaprodi', 'dosen'],
  accreditation: ['admin', 'pimpinan', 'dekan', 'kaprodi'],
  academic: ['admin', 'pimpinan', 'dekan', 'kaprodi'],
  import: ['admin'],
  documents: ['admin', 'pimpinan', 'dekan', 'kaprodi'],
  reports: ['admin', 'pimpinan', 'dekan', 'kaprodi'],
  users: ['admin'],
  history: ['admin'],
  settings: ['admin', 'pimpinan', 'dekan', 'kaprodi', 'dosen'],
};

export const canAccessPage = (role: Role, page: PageKey) => PAGE_ACCESS[page].includes(role);

export type Action = 'editAccreditation' | 'editAcademic' | 'importData' | 'uploadDocument' | 'manageUsers';
const ACTIONS: Record<Action, Role[]> = {
  editAccreditation: ['admin'],
  editAcademic: ['admin'],
  importData: ['admin'],
  uploadDocument: ['admin', 'kaprodi'],
  manageUsers: ['admin'],
};
export const can = (role: Role, action: Action) => ACTIONS[action].includes(role);

/** Cakupan data pengguna, diturunkan dari profil terautentikasi (bukan dari input browser). */
export interface Scope { all: boolean; facultyId: string | null; programId: string | null }
export function scopeOf(user: AppUser): Scope {
  switch (user.role) {
    case 'admin':
    case 'pimpinan':
      return { all: true, facultyId: null, programId: null };
    case 'dekan':
      return { all: false, facultyId: user.faculty_id, programId: null };
    default:
      return { all: false, facultyId: null, programId: user.program_id };
  }
}

export function programInScope(
  scope: Scope,
  program: { id: string; faculty_id: string },
): boolean {
  if (scope.all) return true;
  if (scope.facultyId) return program.faculty_id === scope.facultyId;
  if (scope.programId) return program.id === scope.programId;
  return false;
}

export function facultyInScope(scope: Scope, facultyId: string, programs: { id: string; faculty_id: string }[]): boolean {
  if (scope.all) return true;
  if (scope.facultyId) return facultyId === scope.facultyId;
  if (scope.programId) return programs.some((p) => p.id === scope.programId && p.faculty_id === facultyId);
  return false;
}
