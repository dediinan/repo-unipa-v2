import { autoMap, normalizeDate, validateFileMeta, validateMapping, validateRows, parseWorkbook, type ImportContext } from './importer';
import { buildDemoState } from './demoData';
import { applyRows } from './store';
import * as XLSX from 'xlsx';

const TODAY = '2026-10-18';
const demo = buildDemoState(TODAY);
const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({ ...demo, scope: { all: true, facultyId: null, programId: null }, ...over });
const full = () => ({ ...demo, invites: [], documents: [], importJobs: [], audit: [] });

describe('validasi file', () => {
  it('menolak format/ukuran', () => {
    expect(validateFileMeta('a.txt', 10)).toMatch(/Format/);
    expect(validateFileMeta('a.xlsx', 0)).toMatch(/kosong/);
    expect(validateFileMeta('a.csv', 6 * 1024 * 1024)).toMatch(/Ukuran/);
    expect(validateFileMeta('a.CSV', 100)).toBeNull();
  });
});
describe('pemetaan kolom', () => {
  it('auto-map alias header', () => {
    const m = autoMap('programs', ['Kode', 'Nama Prodi', 'Fakultas', 'Jenjang']);
    expect(m).toEqual({ code: 0, name: 1, faculty_code: 2, level: 3 });
  });
  it('mendeteksi kolom wajib belum dipetakan dan pemetaan ganda', () => {
    expect(validateMapping('programs', ['A'], { code: 0, name: 0, faculty_code: -1, level: -1 }).join('|')).toMatch(/Pemetaan ganda/);
    expect(validateMapping('programs', ['A'], { code: 0, name: -1, faculty_code: -1, level: -1 }).length).toBe(2);
  });
});
describe('validasi baris impor', () => {
  const map = { code: 0, name: 1, faculty_code: 2, level: 3 };
  it('menghitung baru/ubah/tidak berubah/invalid dengan baris+kolom spesifik', () => {
    const rows = [
      ['SIM-PNEW', 'Prodi Baru', 'SIM-FA', 'S1'],       // baru (baris 2)
      ['SIM-PA1', 'Nama Diubah', 'SIM-FA', 'S1'],       // update (baris 3)
      ['SIM-PA2', 'Prodi Simulasi A2', 'SIM-FA', 'S2'], // tidak berubah (baris 4)
      ['SIM-PX', 'X', 'TIDAK-ADA', 'S1'],               // referensi hilang (baris 5)
      ['', 'Tanpa kode', 'SIM-FA', 'S1'],               // wajib kosong (baris 6)
      ['SIM-PNEW', 'Duplikat', 'SIM-FA', 'S1'],         // duplikat dalam file (baris 7)
    ];
    const r = validateRows('programs', rows, map, ctx());
    expect(r.rows.map((x) => x.state)).toEqual(['new', 'update', 'unchanged', 'invalid', 'invalid', 'invalid']);
    expect(r.summary).toMatchObject({ read: 6, valid: 3, invalid: 3, added: 1, updated: 1, unchanged: 1 });
    const e = r.errors.find((x) => x.row === 5)!; expect(e.column).toBe('faculty_code'); expect(e.message).toMatch(/tidak ditemukan/);
    expect(r.errors.find((x) => x.row === 6)!.column).toBe('code');
    expect(r.errors.find((x) => x.row === 7)!.message).toMatch(/duplikat.*baris 2/i);
  });
  it('baris di luar cakupan ditolak', () => {
    const scope = { all: false, facultyId: 'fac-A', programId: null };
    const r = validateRows('students', [['N1', 'x', 'SIM-PB1', 'active', '2020'], ['N2', 'y', 'SIM-PA1', 'active', '2020']], { nim: 0, name: 1, program_code: 2, status: 3, entry_year: 4 }, ctx({ scope }));
    expect(r.rows.map((x) => x.state)).toEqual(['invalid', 'new']);
    expect(r.errors[0].message).toMatch(/cakupan/);
  });
  it('tanggal invalid ditolak; tanggal kosong diberi peringatan (bukan diam-diam)', () => {
    const m = { program_code: 0, agency: 1, rank: 2, start_date: 3, end_date: 4, sk_number: 5, renewal_status: 6 };
    const r = validateRows('accreditations', [['SIM-PA1', 'L', 'Baik', '2020-01-01', '31/02/2030', '', ''], ['SIM-PA1', 'L', 'Baik', '', '', '', '']], m, ctx());
    expect(r.rows[0].state).toBe('invalid'); expect(r.errors.find((e) => e.row === 2)!.column).toBe('end_date');
    expect(r.rows[1].state).toBe('new'); expect(r.summary.warnings).toBe(2);
  });
  it('konflik dengan data tersimpan dihitung', () => {
    const r = validateRows('students', [[demo.students[0].nim, 'x', 'SIM-PB1', 'active', '2020']], { nim: 0, name: 1, program_code: 2, status: 3, entry_year: 4 }, ctx());
    expect(r.summary.conflicts).toBe(1); expect(r.rows[0].state).toBe('invalid');
  });
  it('normalizeDate', () => { expect(normalizeDate('5/3/2030')).toBe('2030-03-05'); expect(normalizeDate('2030-03-05')).toBe('2030-03-05'); expect(normalizeDate('x')).toBeNull(); expect(normalizeDate('')).toBe(''); });
});
describe('commit: idempoten, tidak ada perubahan pada data asal, atomik', () => {
  const map = { code: 0, name: 1, faculty_code: 2, level: 3 };
  it('retry file yang sama tidak menggandakan data', () => {
    const rows = [['SIM-PNEW', 'Prodi Baru', 'SIM-FA', 'S1']];
    const before = full();
    const r1 = validateRows('programs', rows, map, ctx());
    const after1 = applyRows(before, 'programs', r1);
    expect(before.programs.length).toBe(demo.programs.length); // data asal tidak dimutasi
    expect(after1.programs.length).toBe(demo.programs.length + 1);
    const r2 = validateRows('programs', rows, map, ctx({ programs: after1.programs }));
    expect(r2.summary).toMatchObject({ added: 0, updated: 0, unchanged: 1 });
    expect(applyRows(after1, 'programs', r2).programs.length).toBe(after1.programs.length);
  });
  it('kegagalan di tengah batch melempar error sehingga tidak ada hasil parsial', () => {
    const r = validateRows('programs', [['SIM-P1', 'A', 'SIM-FA', 'S1'], ['SIM-P2', 'B', 'SIM-FA', 'S1']], map, ctx());
    r.rows[1].values.faculty_code = 'HILANG'; // simulasi referensi hilang saat commit
    const before = full();
    expect(() => applyRows(before, 'programs', r)).toThrow(/tidak ditemukan/);
    expect(before.programs.length).toBe(demo.programs.length);
  });
});
describe('parse XLSX & CSV', () => {
  it('membaca CSV dan XLSX dengan sheet ganda', () => {
    const csv = new TextEncoder().encode('kode,nama\nA,Satu\nB,Dua\n');
    expect(parseWorkbook(csv.buffer as ArrayBuffer)[0].rows).toEqual([['kode', 'nama'], ['A', 'Satu'], ['B', 'Dua']]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['h'], ['1']]), 'S1');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['h2'], ['2']]), 'S2');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const sheets = parseWorkbook(buf);
    expect(sheets.map((s) => s.name)).toEqual(['S1', 'S2']);
  });
});
