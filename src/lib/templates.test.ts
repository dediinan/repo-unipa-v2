import * as XLSX from 'xlsx';
import { DATASETS, DATA_SHEET, GUIDE_SHEET, autoMap, columnGuide, parseWorkbook, templateCsv, templateFileName, templateXlsx, validateMapping } from './importer';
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
    expect(sheets.map((s) => s.name)).toEqual([DATA_SHEET, GUIDE_SHEET]);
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
