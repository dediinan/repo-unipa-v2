import type { Accreditation, AppUser, Faculty, Lecturer, Program, Student } from './types';
import { addDays } from './accreditation';

/**
 * DATA SIMULASI. Seluruh nama, kode, nomor SK, dan tanggal di bawah ini fiktif dan
 * dibuat hanya untuk mode demo. Bukan data resmi UNIPA.
 */
export interface DemoState {
  faculties: Faculty[]; programs: Program[]; students: Student[]; lecturers: Lecturer[];
  accreditations: Accreditation[]; users: AppUser[];
}

export function buildDemoState(today: string): DemoState {
  const faculties: Faculty[] = ['A', 'B', 'C'].map((k) => ({ id: `fac-${k}`, code: `SIM-F${k}`, name: `Fakultas Simulasi ${k}` }));
  const programs: Program[] = [];
  const perFaculty: Record<string, number> = { A: 3, B: 3, C: 2 };
  for (const f of faculties) {
    const k = f.id.slice(-1);
    for (let i = 1; i <= perFaculty[k]; i++) {
      programs.push({ id: `prog-${k}${i}`, code: `SIM-P${k}${i}`, name: `Prodi Simulasi ${k}${i}`, faculty_id: f.id, level: i % 2 ? 'S1' : 'S2' });
    }
  }
  // Variasi sisa hari sengaja mencakup batas 181/180/1/0/-1 dan data tanggal kosong.
  const offsets: (number | null)[] = [181, 180, 1, 0, -1, 400, null, -200];
  const agencies = ['Lembaga Simulasi 1', 'Lembaga Simulasi 2'];
  const ranks = ['Unggul', 'Baik Sekali', 'Baik'];
  const renewals = ['none', 'preparing', 'submitted', 'none', 'visited', 'none', 'none', 'preparing'] as const;
  const accreditations: Accreditation[] = programs.map((p, i) => {
    const off = offsets[i];
    return {
      id: `acc-${p.id}`, program_id: p.id, agency: agencies[i % 2], rank: ranks[i % 3],
      start_date: off === null ? null : addDays(today, off - 1825),
      end_date: off === null ? null : addDays(today, off),
      sk_number: `SK-SIM/${String(i + 1).padStart(3, '0')}`,
      renewal_status: renewals[i],
    };
  });
  const students: Student[] = [];
  programs.forEach((p, pi) => {
    for (let i = 1; i <= 25 + pi * 7; i++) {
      students.push({
        id: `stu-${p.id}-${i}`, nim: `SIM${pi + 1}${String(i).padStart(4, '0')}`, name: `Mahasiswa Simulasi ${pi + 1}-${i}`,
        program_id: p.id, status: i % 9 === 0 ? 'inactive' : 'active', entry_year: 2019 + (i % 6),
      });
    }
  });
  const lecturers: Lecturer[] = [];
  programs.forEach((p, pi) => {
    for (let i = 1; i <= 4 + (pi % 3); i++) {
      lecturers.push({ id: `lec-${p.id}-${i}`, nidn: `SIMD${pi + 1}${String(i).padStart(3, '0')}`, name: `Dosen Simulasi ${pi + 1}-${i}`, program_id: p.id });
    }
  });
  const users: AppUser[] = [
    { id: 'u-admin', name: 'Admin Simulasi', email: 'admin@simulasi.invalid', role: 'admin', faculty_id: null, program_id: null, active: true },
    { id: 'u-pimpinan', name: 'Pimpinan Simulasi', email: 'pimpinan@simulasi.invalid', role: 'pimpinan', faculty_id: null, program_id: null, active: true },
    { id: 'u-dekan', name: 'Dekan Simulasi A', email: 'dekan.a@simulasi.invalid', role: 'dekan', faculty_id: 'fac-A', program_id: null, active: true },
    { id: 'u-kaprodi', name: 'Kaprodi Simulasi A1', email: 'kaprodi.a1@simulasi.invalid', role: 'kaprodi', faculty_id: 'fac-A', program_id: 'prog-A1', active: true },
    { id: 'u-dosen', name: 'Dosen Simulasi A1', email: 'dosen.a1@simulasi.invalid', role: 'dosen', faculty_id: 'fac-A', program_id: 'prog-A1', active: true },
    { id: 'u-dekan-b', name: 'Dekan Simulasi B', email: 'dekan.b@simulasi.invalid', role: 'dekan', faculty_id: 'fac-B', program_id: null, active: true },
  ];
  return { faculties, programs, students, lecturers, accreditations, users };
}
