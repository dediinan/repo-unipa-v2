import { safeCell, toCsv, toXlsxBytes } from './exporter';
import { validateDocument, safeFileName } from './files';
import { id, en } from './i18n';
import { canAccessPage, programInScope, scopeOf, can } from './permissions';
import { buildDemoState } from './demoData';
import * as XLSX from 'xlsx';

describe('ekspor aman', () => {
  it('menetralkan formula injection', () => {
    for (const v of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tx', '\rx']) expect(String(safeCell(v)).startsWith("'")).toBe(true);
    expect(safeCell('biasa')).toBe('biasa'); expect(safeCell(5)).toBe(5);
  });
  it('CSV meng-escape kutip/koma dan formula', () => {
    expect(toCsv(['a', 'b'], [['x,"y"', '=HYPERLINK("http://x")']])).toBe('a,b\r\n"x,""y""","\'=HYPERLINK(""http://x"")"');
  });
  it('XLSX berisi sel yang telah dinetralkan', () => {
    const wb = XLSX.read(toXlsxBytes('s', ['h'], [['=1+1']]), { type: 'array' });
    expect(wb.Sheets.s.A2.v).toBe("'=1+1");
  });
});
describe('validasi dokumen', () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0, 0, 0]);
  it('menerima PDF sah, menolak ekstensi/MIME/isi yang tidak cocok & ukuran', () => {
    expect(validateDocument('a.pdf', 'application/pdf', 100, pdf)).toBeNull();
    expect(validateDocument('a.exe', 'application/pdf', 100, pdf)).toMatch(/Ekstensi/);
    expect(validateDocument('a.pdf', 'text/html', 100, pdf)).toMatch(/MIME/);
    expect(validateDocument('a.pdf', 'application/pdf', 100, new Uint8Array([0x4d, 0x5a, 0, 0, 0, 0, 0, 0]))).toMatch(/Isi file/);
    expect(validateDocument('a.pdf', 'application/pdf', 11 * 1024 * 1024, pdf)).toMatch(/10 MB/);
  });
  it('nama file aman', () => { expect(safeFileName('../../etc/passwd')).not.toMatch(/[\\/]/); expect(safeFileName('a'.repeat(300)).length).toBe(150); });
});
describe('i18n', () => {
  const keys = (o: unknown, p = ''): string[] => typeof o === 'object' && o ? Object.entries(o).flatMap(([k, v]) => keys(v, p + k + '.')) : [p];
  it('ID dan EN memiliki kunci identik dan tidak ada nilai kosong', () => {
    expect(keys(en).sort()).toEqual(keys(id).sort());
    expect(keys(id).length).toBeGreaterThan(200);
    const vals = (o: unknown): string[] => typeof o === 'object' && o ? Object.values(o).flatMap(vals) : [String(o)];
    expect(vals(id).every((v) => v.trim().length > 0)).toBe(true);
    expect(vals(en).every((v) => v.trim().length > 0)).toBe(true);
  });
});
describe('RBAC', () => {
  const d = buildDemoState('2026-10-18');
  const u = (i: string) => d.users.find((x) => x.id === i)!;
  it('akses halaman', () => {
    expect(canAccessPage('dosen', 'import')).toBe(false); expect(canAccessPage('dosen', 'users')).toBe(false); expect(canAccessPage('dekan', 'import')).toBe(false);
    expect(canAccessPage('admin', 'users')).toBe(true); expect(can('dekan', 'editAccreditation')).toBe(false);
  });
  it('cakupan dekan/kaprodi; peran tanpa cakupan gagal-tertutup', () => {
    const pA1 = d.programs.find((p) => p.id === 'prog-A1')!, pB1 = d.programs.find((p) => p.id === 'prog-B1')!;
    expect(programInScope(scopeOf(u('u-dekan')), pA1)).toBe(true); expect(programInScope(scopeOf(u('u-dekan')), pB1)).toBe(false);
    expect(programInScope(scopeOf(u('u-kaprodi')), pB1)).toBe(false);
    expect(programInScope(scopeOf({ ...u('u-dekan'), faculty_id: null }), pA1)).toBe(false);
  });
});
