import { useMemo } from 'react';
import { useStore } from './store';
import { daysUntil, validityStatus } from './accreditation';
import { programInScope, facultyInScope } from './permissions';
import type { Accreditation, ValidityStatus } from './types';

export interface AccRow extends Accreditation {
  program_name: string; program_code: string; faculty_id: string; faculty_name: string;
  days: number | null; validity: ValidityStatus; doc_count: number;
}

/** Semua data difilter berdasarkan cakupan profil pengguna terautentikasi. */
export function useScoped() {
  const { data, scope, today } = useStore();
  return useMemo(() => {
    const s = scope ?? { all: false, facultyId: null, programId: null };
    const programs = data.programs.filter((p) => programInScope(s, p));
    const pIds = new Set(programs.map((p) => p.id));
    const faculties = data.faculties.filter((f) => facultyInScope(s, f.id, data.programs));
    const students = data.students.filter((x) => pIds.has(x.program_id));
    const lecturers = data.lecturers.filter((x) => pIds.has(x.program_id));
    const progMap = new Map(data.programs.map((p) => [p.id, p]));
    const facMap = new Map(data.faculties.map((f) => [f.id, f]));
    const docs = data.documents.filter((d) => pIds.has(d.program_id));
    const accreditations: AccRow[] = data.accreditations
      .filter((a) => pIds.has(a.program_id))
      .map((a) => {
        const p = progMap.get(a.program_id)!;
        return {
          ...a, program_name: p.name, program_code: p.code, faculty_id: p.faculty_id, faculty_name: facMap.get(p.faculty_id)?.name ?? '',
          days: daysUntil(a.end_date, today), validity: validityStatus(a.end_date, today),
          doc_count: docs.filter((d) => d.accreditation_id === a.id).length,
        };
      })
      .sort((x, y) => (x.days ?? Number.POSITIVE_INFINITY) - (y.days ?? Number.POSITIVE_INFINITY));
    return { scope: s, programs, faculties, students, lecturers, accreditations, documents: docs, progMap, facMap };
  }, [data, scope, today]);
}

export function scopeLabel(scope: { all: boolean; facultyId: string | null; programId: string | null }, facMap: Map<string, { name: string }>, progMap: Map<string, { name: string }>, allLabel: string) {
  if (scope.all) return allLabel;
  if (scope.facultyId) return facMap.get(scope.facultyId)?.name ?? '-';
  if (scope.programId) return progMap.get(scope.programId)?.name ?? '-';
  return '-';
}
