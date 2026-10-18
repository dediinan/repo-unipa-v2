import * as XLSX from 'xlsx';
import { DATASETS, DATA_SHEET, GUIDE_SHEET, REF_FOR, REF_SHEETS, isHelperSheet, autoMap, columnGuide, parseWorkbook, templateCsv, templateFileName, templateXlsx, validateMapping } from './importer';
import type { DatasetKey } from './types';

const KEYS = Object.keys(DATASETS) as DatasetKey[];
const toBuf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

describe.each(KEYS)('template dataset %s', (k) => {
  const keys = DATASETS[k].columns.map((c) => c.key);

  it('CSV: satu baris header berisi kunci kolom, tanpa data contoh', () => {
    expect(templateCsv(k)).toBe(keys.join(',') + '\n');
  });

  it('Excel: sheet Data hanya header; sheet Petunjuk memuat semua kolom; header terpetakan otomatis tanpa masalah', () => {
    const sheets = parseWorkbook(toBuf(templateXlsx(k)));
    const ref = REF_FOR[k];
    expect(sheets.map((s) => s.name)).toEqual([DATA_SHEET, GUIDE_SHEET, ...(ref ? [REF_SHEETS[ref].id] : [])]);
    expect(sheets[0].rows).toEqual([keys]);
    const map = autoMap(k, sheets[0].rows[0]);
    expect(Object.values(map).every((i) => i >= 0)).toBe(true);
    expect(validateMapping(k, sheets[0].rows[0], map)).toEqual([]);
    const guideText = sheets[1].rows.flat().join('|');
    keys.forEach((key) => expect(guideText).toContain(key));
  });

  it('petunjuk: lengkap untuk tiap kolom, dua bahasa, wajib sesuai spesifikasi', () => {
    for (const lang of ['id', 'en'] as const) {
      const g = columnGuide(k, lang);
      expect(g.map((r) => r.key)).toEqual(keys);
      g.forEach((r) => { expect(r.format.length).toBeGreaterThan(5); expect(r.example).not.toBe(''); });
    }
    expect(columnGuide(k).map((r) => r.required)).toEqual(DATASETS[k].columns.map((c) => c.required));
  });

  it('nama berkas mengikuti dataset', () => {
    expect(templateFileName(k, 'csv')).toBe(`template_${k}.csv`);
    expect(templateFileName(k, 'xlsx')).toBe(`template_${k}.xlsx`);
  });
});

it('template berbeda untuk tiap dataset', () => {
  expect(new Set(KEYS.map(templateCsv)).size).toBe(KEYS.length);
});

it('contoh pada petunjuk tidak masuk sheet Data (tidak bisa terimpor tanpa sengaja)', () => {
  const wb = XLSX.read(templateXlsx('students'), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[DATA_SHEET], { header: 1 });
  expect(rows).toHaveLength(1);
});

describe('lembar rujukan kode dari master data', () => {
  const refs = {
    faculties: [{ code: 'FT', name: 'Fakultas Teknik' }, { code: 'FE', name: 'Fakultas Ekonomi' }],
    programs: [{ code: 'TI', name: 'Teknik Informatika', faculty: 'Fakultas Teknik', level: 'S1' }, { code: 'AK', name: 'Akuntansi', faculty: 'Fakultas Ekonomi', level: 'S1' }],
  };
  const sheet = (k: DatasetKey, lang: 'id' | 'en' = 'id') => parseWorkbook(toBuf(templateXlsx(k, lang, refs)));

  it('template program studi memuat sheet "Kode Fakultas" terurut dari master; sheet Data tetap hanya header', () => {
    const s = sheet('programs');
    expect(s.map((x) => x.name)).toEqual([DATA_SHEET, GUIDE_SHEET, 'Kode Fakultas']);
    expect(s[2].rows).toEqual([['Kode fakultas', 'Nama fakultas'], ['FE', 'Fakultas Ekonomi'], ['FT', 'Fakultas Teknik']]);
    expect(s[0].rows).toHaveLength(1);
  });
  it.each(['students', 'lecturers', 'accreditations'] as const)('template %s memuat sheet "Kode Prodi" dengan fakultas dan jenjang', (k) => {
    const s = sheet(k);
    expect(s.map((x) => x.name)).toEqual([DATA_SHEET, GUIDE_SHEET, 'Kode Prodi']);
    expect(s[2].rows).toEqual([['Kode prodi', 'Nama program studi', 'Fakultas', 'Jenjang'], ['AK', 'Akuntansi', 'Fakultas Ekonomi', 'S1'], ['TI', 'Teknik Informatika', 'Fakultas Teknik', 'S1']]);
  });
  it('fakultas tidak punya lembar rujukan; versi Inggris memakai nama sheet Inggris; master kosong diberi catatan', () => {
    expect(sheet('faculties').map((x) => x.name)).toEqual([DATA_SHEET, GUIDE_SHEET]);
    expect(sheet('students', 'en').map((x) => x.name)).toEqual([DATA_SHEET, GUIDE_SHEET, 'Program Codes']);
    const empty = parseWorkbook(toBuf(templateXlsx('students', 'id', {})));
    expect(empty[2].rows[1][0]).toMatch(/Belum ada data master/);
  });
  it('lembar bantu dikenali sehingga tidak ikut diimpor', () => {
    for (const n of [GUIDE_SHEET, 'Kode Fakultas', 'Kode Prodi', 'Faculty Codes', 'Program Codes']) expect(isHelperSheet(n)).toBe(true);
    expect(isHelperSheet(DATA_SHEET)).toBe(false);
  });
});
