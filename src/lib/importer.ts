import * as XLSX from 'xlsx';
import type { Accreditation, DatasetKey, Faculty, ImportErrorRec, Lecturer, Program, Student } from './types';
import { RENEWAL_STATUSES } from './types';
import { parseCalendarDate } from './accreditation';
import { programInScope, type Scope } from './permissions';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 20_000;

export interface ColDef { key: string; label: string; required: boolean; aliases: string[] }
export type Values = Record<string, string>;

export interface ImportContext {
  faculties: Faculty[]; programs: Program[]; students: Student[];
  lecturers: Lecturer[]; accreditations: Accreditation[]; scope: Scope;
}

type Adder = (column: string, message: string, severity?: 'error' | 'warning') => void;

interface DatasetSpec {
  columns: ColDef[];
  keyOf: (v: Values) => string;
  existing: (ctx: ImportContext) => Map<string, Values>;
  check: (v: Values, ctx: ImportContext, add: Adder) => void;
}

const col = (key: string, label: string, required: boolean, aliases: string[] = []): ColDef => ({ key, label, required, aliases });

export function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';
  let iso = s;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return parseCalendarDate(iso) === null ? null : iso;
}

const byId = <T extends { id: string }>(arr: T[]) => new Map(arr.map((x) => [x.id, x]));

export const DATASETS: Record<DatasetKey, DatasetSpec> = {
  faculties: {
    columns: [col('code', 'Kode fakultas', true, ['kode', 'kode_fakultas', 'code']), col('name', 'Nama fakultas', true, ['nama', 'nama_fakultas', 'name'])],
    keyOf: (v) => v.code,
    existing: (c) => new Map(c.faculties.map((f) => [f.code, { code: f.code, name: f.name }])),
    check: (v, c, add) => {
      if (!c.scope.all) add('code', 'Di luar cakupan akses Anda: hanya cakupan universitas yang boleh mengimpor fakultas.');
      if (v.name && v.name.length > 200) add('name', 'Nama terlalu panjang (maks. 200 karakter).');
    },
  },
  programs: {
    columns: [
      col('code', 'Kode prodi', true, ['kode', 'kode_prodi', 'code']),
      col('name', 'Nama prodi', true, ['nama', 'nama_prodi', 'name', 'program_studi']),
      col('faculty_code', 'Kode fakultas', true, ['fakultas', 'kode_fakultas', 'faculty']),
      col('level', 'Jenjang', false, ['jenjang', 'level']),
    ],
    keyOf: (v) => v.code,
    existing: (c) => {
      const f = byId(c.faculties);
      return new Map(c.programs.map((p) => [p.code, { code: p.code, name: p.name, faculty_code: f.get(p.faculty_id)?.code ?? '', level: p.level }]));
    },
    check: (v, c, add) => {
      const fac = c.faculties.find((f) => f.code === v.faculty_code);
      if (v.faculty_code && !fac) { add('faculty_code', `Fakultas dengan kode "${v.faculty_code}" tidak ditemukan.`); return; }
      if (fac && !programInScope(c.scope, { id: '', faculty_id: fac.id }) && !c.scope.all) add('faculty_code', 'Fakultas di luar cakupan akses Anda.');
      const ex = c.programs.find((p) => p.code === v.code);
      if (ex && fac && ex.faculty_id !== fac.id) add('faculty_code', 'Prodi sudah terdaftar pada fakultas lain (konflik).');
    },
  },
  students: {
    columns: [
      col('nim', 'NIM', true, ['nim', 'nomor_induk']), col('name', 'Nama', true, ['nama', 'name']),
      col('program_code', 'Kode prodi', true, ['kode_prodi', 'prodi', 'program']),
      col('status', 'Status (active/inactive)', false, ['status']), col('entry_year', 'Tahun masuk', false, ['angkatan', 'tahun_masuk']),
    ],
    keyOf: (v) => v.nim,
    existing: (c) => {
      const p = byId(c.programs);
      return new Map(c.students.map((s) => [s.nim, { nim: s.nim, name: s.name, program_code: p.get(s.program_id)?.code ?? '', status: s.status, entry_year: s.entry_year ? String(s.entry_year) : '' }]));
    },
    check: (v, c, add) => {
      const prog = c.programs.find((p) => p.code === v.program_code);
      if (v.program_code && !prog) add('program_code', `Prodi dengan kode "${v.program_code}" tidak ditemukan.`);
      else if (prog && !programInScope(c.scope, prog)) add('program_code', 'Prodi di luar cakupan akses Anda.');
      if (v.status && !['active', 'inactive'].includes(v.status)) add('status', 'Status harus "active" atau "inactive".');
      if (v.entry_year && !/^(19|20)\d{2}$/.test(v.entry_year)) add('entry_year', 'Tahun masuk tidak valid.');
      const ex = c.students.find((s) => s.nim === v.nim);
      if (ex && prog && ex.program_id !== prog.id) add('program_code', 'NIM sudah terdaftar pada prodi lain (konflik).');
    },
  },
  lecturers: {
    columns: [col('nidn', 'NIDN/NIP', true, ['nidn', 'nip']), col('name', 'Nama', true, ['nama', 'name']), col('program_code', 'Kode prodi', true, ['kode_prodi', 'prodi', 'program'])],
    keyOf: (v) => v.nidn,
    existing: (c) => {
      const p = byId(c.programs);
      return new Map(c.lecturers.map((l) => [l.nidn, { nidn: l.nidn, name: l.name, program_code: p.get(l.program_id)?.code ?? '' }]));
    },
    check: (v, c, add) => {
      const prog = c.programs.find((p) => p.code === v.program_code);
      if (v.program_code && !prog) add('program_code', `Prodi dengan kode "${v.program_code}" tidak ditemukan.`);
      else if (prog && !programInScope(c.scope, prog)) add('program_code', 'Prodi di luar cakupan akses Anda.');
      const ex = c.lecturers.find((l) => l.nidn === v.nidn);
      if (ex && prog && ex.program_id !== prog.id) add('program_code', 'NIDN sudah terdaftar pada prodi lain (konflik).');
    },
  },
  accreditations: {
    columns: [
      col('program_code', 'Kode prodi', true, ['kode_prodi', 'prodi', 'program']),
      col('agency', 'Lembaga akreditasi', true, ['lembaga', 'agency']),
      col('rank', 'Peringkat', true, ['peringkat', 'rank']),
      col('start_date', 'Tanggal mulai', false, ['mulai', 'tanggal_mulai', 'start']),
      col('end_date', 'Tanggal akhir', false, ['akhir', 'tanggal_akhir', 'berakhir', 'end']),
      col('sk_number', 'Nomor SK', false, ['sk', 'no_sk', 'nomor_sk']),
      col('renewal_status', 'Status perpanjangan', false, ['perpanjangan', 'status_perpanjangan']),
    ],
    keyOf: (v) => [v.program_code, v.agency, v.rank, v.start_date].join('|'),
    existing: (c) => {
      const p = byId(c.programs);
      return new Map(c.accreditations.map((a) => {
        const v: Values = { program_code: p.get(a.program_id)?.code ?? '', agency: a.agency, rank: a.rank, start_date: a.start_date ?? '', end_date: a.end_date ?? '', sk_number: a.sk_number, renewal_status: a.renewal_status };
        return [[v.program_code, v.agency, v.rank, v.start_date].join('|'), v];
      }));
    },
    check: (v, c, add) => {
      const prog = c.programs.find((p) => p.code === v.program_code);
      if (v.program_code && !prog) add('program_code', `Prodi dengan kode "${v.program_code}" tidak ditemukan.`);
      else if (prog && !programInScope(c.scope, prog)) add('program_code', 'Prodi di luar cakupan akses Anda.');
      if (v.renewal_status && !(RENEWAL_STATUSES as string[]).includes(v.renewal_status)) add('renewal_status', `Status perpanjangan harus salah satu dari: ${RENEWAL_STATUSES.join(', ')}.`);
      if (!v.start_date) add('start_date', 'Tanggal mulai kosong: data akan ditandai "Data belum lengkap".', 'warning');
      if (!v.end_date) add('end_date', 'Tanggal akhir kosong: data akan ditandai "Data belum lengkap".', 'warning');
      if (v.start_date && v.end_date && v.end_date < v.start_date) add('end_date', 'Tanggal akhir sebelum tanggal mulai.');
    },
  },
};

export function validateFileMeta(name: string, size: number): string | null {
  if (!/\.(xlsx|csv)$/i.test(name)) return 'Format file tidak didukung. Gunakan .xlsx atau .csv.';
  if (size === 0) return 'File kosong.';
  if (size > MAX_FILE_BYTES) return `Ukuran file melebihi batas ${MAX_FILE_BYTES / 1024 / 1024} MB.`;
  return null;
}

export interface ParsedSheet { name: string; rows: string[][] }

export function parseWorkbook(buf: ArrayBuffer): ParsedSheet[] {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  return wb.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, dateNF: 'yyyy-mm-dd', defval: '', blankrows: false });
    return { name, rows: rows.map((r) => r.map((c) => String(c ?? '').trim())) };
  });
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** Pemetaan otomatis: key kolom tujuan -> indeks header sumber (-1 bila tidak ada). */
export function autoMap(dataset: DatasetKey, headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  const used = new Set<number>();
  for (const c of DATASETS[dataset].columns) {
    const names = [c.key, norm(c.label), ...c.aliases].map(norm);
    const idx = headers.findIndex((h, i) => !used.has(i) && names.includes(norm(h)));
    map[c.key] = idx;
    if (idx >= 0) used.add(idx);
  }
  return map;
}

export function validateMapping(dataset: DatasetKey, headers: string[], mapping: Record<string, number>): string[] {
  const problems: string[] = [];
  const seen = new Map<number, string>();
  for (const c of DATASETS[dataset].columns) {
    const i = mapping[c.key] ?? -1;
    if (i < 0) { if (c.required) problems.push(`Kolom wajib "${c.label}" belum dipetakan.`); continue; }
    if (seen.has(i)) problems.push(`Pemetaan ganda: header "${headers[i]}" dipakai untuk "${seen.get(i)}" dan "${c.label}".`);
    else seen.set(i, c.label);
  }
  return problems;
}

export function unmappedHeaders(headers: string[], mapping: Record<string, number>): string[] {
  const used = new Set(Object.values(mapping));
  return headers.filter((_, i) => !used.has(i));
}

export type RowState = 'new' | 'update' | 'unchanged' | 'invalid';
export interface RowResult { row: number; state: RowState; values: Values; errors: ImportErrorRec[] }
export interface ValidationSummary {
  read: number; valid: number; invalid: number; added: number; updated: number; unchanged: number; conflicts: number; warnings: number;
}
export interface ValidationResult { rows: RowResult[]; errors: ImportErrorRec[]; summary: ValidationSummary }

/** Validasi murni: tidak mengubah data tersimpan. `row` = nomor baris di spreadsheet (header = baris 1). */
export function validateRows(dataset: DatasetKey, dataRows: string[][], mapping: Record<string, number>, ctx: ImportContext): ValidationResult {
  const spec = DATASETS[dataset];
  const existing = spec.existing(ctx);
  const seenKeys = new Map<string, number>();
  const results: RowResult[] = [];
  const allErrors: ImportErrorRec[] = [];
  let conflicts = 0;

  dataRows.forEach((cells, i) => {
    const rowNo = i + 2;
    const errs: ImportErrorRec[] = [];
    const add: Adder = (column, message, severity = 'error') => errs.push({ row: rowNo, column, message, severity });
    const v: Values = {};
    for (const c of spec.columns) {
      const idx = mapping[c.key] ?? -1;
      v[c.key] = idx >= 0 ? (cells[idx] ?? '').trim() : '';
    }
    for (const c of spec.columns) {
      if (c.required && !v[c.key]) add(c.key, `Nilai wajib kosong: "${c.label}".`);
    }
    for (const dk of ['start_date', 'end_date']) {
      if (dk in v && v[dk]) {
        const n = normalizeDate(v[dk]);
        if (n === null) add(dk, `Tanggal tidak valid: "${v[dk]}". Gunakan YYYY-MM-DD atau DD/MM/YYYY.`);
        else v[dk] = n;
      }
    }
    if (dataset === 'students' && !v.status) v.status = 'active';
    if (dataset === 'accreditations' && !v.renewal_status) v.renewal_status = 'none';

    const hasBlocking = errs.some((e) => e.severity === 'error');
    if (!hasBlocking) {
      const key = spec.keyOf(v);
      const prev = seenKeys.get(key);
      if (prev !== undefined) add(spec.columns[0].key, `ID duplikat dalam file (sama dengan baris ${prev}).`);
      else seenKeys.set(key, rowNo);
      spec.check(v, ctx, add);
    }

    const blocking = errs.some((e) => e.severity === 'error');
    if (errs.some((e) => e.severity === 'error' && /konflik/i.test(e.message))) conflicts++;
    let state: RowState = 'invalid';
    if (!blocking) {
      const ex = existing.get(spec.keyOf(v));
      if (!ex) state = 'new';
      else state = spec.columns.every((c) => (ex[c.key] ?? '') === (v[c.key] ?? '')) ? 'unchanged' : 'update';
    }
    results.push({ row: rowNo, state, values: v, errors: errs });
    allErrors.push(...errs);
  });

  const count = (s: RowState) => results.filter((r) => r.state === s).length;
  const invalid = count('invalid');
  return {
    rows: results,
    errors: allErrors,
    summary: {
      read: results.length, valid: results.length - invalid, invalid,
      added: count('new'), updated: count('update'), unchanged: count('unchanged'),
      conflicts, warnings: allErrors.filter((e) => e.severity === 'warning').length,
    },
  };
}

export function templateCsv(dataset: DatasetKey): string {
  const spec = DATASETS[dataset];
  const header = spec.columns.map((c) => c.key).join(',');
  return header + '\n';
}

/* ---------- Template unduhan + petunjuk kolom ---------- */

export const GUIDE_SHEET = 'Petunjuk';
export const DATA_SHEET = 'Data';
type Lang = 'id' | 'en';
interface ColGuide { id: string; en: string; example: string }
const TXT = { id: 'Teks. Format kolom sebagai Text di Excel agar angka 0 di depan tidak hilang.', en: 'Text. Format the column as Text in Excel so leading zeros are kept.' };

/** Keterangan format dan contoh per kolom. Contoh hanya ilustrasi (bukan data resmi) dan TIDAK dimasukkan ke sheet Data. */
const GUIDE: Record<DatasetKey, Record<string, ColGuide>> = {
  faculties: {
    code: { id: 'Teks unik per fakultas, tanpa spasi. Dipakai sebagai kunci; kode yang sudah ada akan diperbarui.', en: 'Unique text per faculty, no spaces. Used as the key; an existing code is updated.', example: 'FK-01' },
    name: { id: 'Nama lengkap fakultas (maks. 200 karakter).', en: 'Full faculty name (max. 200 characters).', example: 'Fakultas Contoh' },
  },
  programs: {
    code: { id: 'Teks unik per program studi. Dipakai sebagai kunci.', en: 'Unique text per study program. Used as the key.', example: 'PS-101' },
    name: { id: 'Nama program studi.', en: 'Study program name.', example: 'Program Studi Contoh' },
    faculty_code: { id: 'Kode fakultas yang SUDAH ada di sistem. Impor dataset Fakultas lebih dulu.', en: 'Code of a faculty that ALREADY exists. Import the Faculties dataset first.', example: 'FK-01' },
    level: { id: 'Jenjang, mis. D3, S1, S2, S3 (boleh kosong).', en: 'Level, e.g. D3, S1, S2, S3 (may be empty).', example: 'S1' },
  },
  students: {
    nim: { id: TXT.id + ' Dipakai sebagai kunci.', en: TXT.en + ' Used as the key.', example: '202001001' },
    name: { id: 'Nama mahasiswa.', en: 'Student name.', example: 'Nama Contoh' },
    program_code: { id: 'Kode prodi yang SUDAH ada di sistem dan berada dalam cakupan akses Anda.', en: 'Code of a program that ALREADY exists and is within your access scope.', example: 'PS-101' },
    status: { id: 'Hanya "active" atau "inactive" (kosong = active).', en: 'Only "active" or "inactive" (empty = active).', example: 'active' },
    entry_year: { id: 'Tahun 4 digit, mis. 2021 (boleh kosong).', en: '4-digit year, e.g. 2021 (may be empty).', example: '2021' },
  },
  lecturers: {
    nidn: { id: TXT.id + ' Dipakai sebagai kunci.', en: TXT.en + ' Used as the key.', example: '0001018001' },
    name: { id: 'Nama dosen.', en: 'Lecturer name.', example: 'Nama Contoh' },
    program_code: { id: 'Kode prodi yang SUDAH ada di sistem dan berada dalam cakupan akses Anda.', en: 'Code of a program that ALREADY exists and is within your access scope.', example: 'PS-101' },
  },
  accreditations: {
    program_code: { id: 'Kode prodi yang SUDAH ada di sistem.', en: 'Code of a program that ALREADY exists.', example: 'PS-101' },
    agency: { id: 'Nama lembaga akreditasi.', en: 'Accreditation agency name.', example: 'Lembaga Contoh' },
    rank: { id: 'Peringkat akreditasi sesuai SK.', en: 'Accreditation rank as stated in the decree.', example: 'Baik Sekali' },
    start_date: { id: 'Tanggal YYYY-MM-DD atau DD/MM/YYYY. Kosong = "Data belum lengkap".', en: 'Date YYYY-MM-DD or DD/MM/YYYY. Empty = "Incomplete data".', example: '2024-01-15' },
    end_date: { id: 'Tanggal YYYY-MM-DD atau DD/MM/YYYY. Tidak boleh sebelum tanggal mulai. Kosong = "Data belum lengkap".', en: 'Date YYYY-MM-DD or DD/MM/YYYY. Must not be before the start date. Empty = "Incomplete data".', example: '2029-01-14' },
    sk_number: { id: 'Nomor SK akreditasi (boleh kosong).', en: 'Accreditation decree number (may be empty).', example: '123/SK/CONTOH/2024' },
    renewal_status: { id: `Salah satu dari: ${RENEWAL_STATUSES.join(', ')} (boleh kosong).`, en: `One of: ${RENEWAL_STATUSES.join(', ')} (may be empty).`, example: RENEWAL_STATUSES[0] },
  },
};

export interface GuideRow { key: string; label: string; required: boolean; format: string; example: string }
export function columnGuide(dataset: DatasetKey, lang: Lang = 'id'): GuideRow[] {
  return DATASETS[dataset].columns.map((c) => {
    const g = GUIDE[dataset][c.key];
    return { key: c.key, label: c.label, required: c.required, format: g?.[lang] ?? '', example: g?.example ?? '' };
  });
}

export function templateFileName(dataset: DatasetKey, ext: 'csv' | 'xlsx'): string { return `template_${dataset}.${ext}`; }

/** Berkas Excel: sheet "Data" hanya berisi header (siap diisi) + sheet "Petunjuk" (aturan kolom dan contoh). */
/** Data master terbaru untuk lembar rujukan kode di template (diambil dari master data saat berkas diunduh). */
export interface TemplateRefs {
  faculties?: { code: string; name: string }[];
  programs?: { code: string; name: string; faculty: string; level: string }[];
}
export const REF_SHEETS = { faculties: { id: 'Kode Fakultas', en: 'Faculty Codes' }, programs: { id: 'Kode Prodi', en: 'Program Codes' } } as const;
/** Lembar bantu pada template (petunjuk/rujukan kode) yang bukan data untuk diimpor. */
export const isHelperSheet = (name: string) => name === GUIDE_SHEET || Object.values(REF_SHEETS).some((r) => r.id === name || r.en === name);
/** Dataset yang kolomnya merujuk kode master: lembar rujukan apa yang ditambahkan. */
export const REF_FOR: Partial<Record<DatasetKey, 'faculties' | 'programs'>> = { programs: 'faculties', students: 'programs', lecturers: 'programs', accreditations: 'programs' };

export function templateXlsx(dataset: DatasetKey, lang: Lang = 'id', refs: TemplateRefs = {}): Uint8Array {
  const spec = DATASETS[dataset];
  const guide = columnGuide(dataset, lang);
  const id = lang === 'id';
  const dataWs = XLSX.utils.aoa_to_sheet([spec.columns.map((c) => c.key)]);
  dataWs['!cols'] = spec.columns.map((c) => ({ wch: Math.max(14, c.key.length + 4) }));
  const aoa: string[][] = [
    [id ? 'Petunjuk pengisian' : 'Filling instructions'],
    [id ? 'Isi data pada sheet "Data" mulai baris 2. Jangan ubah nama kolom di baris 1 dan jangan mengubah urutan atau menghapus kolom wajib.' : 'Fill in data on the "Data" sheet from row 2. Do not rename the columns in row 1 or remove required columns.'],
    [id ? 'Contoh di bawah hanya ilustrasi, bukan data resmi. Jangan disalin ke sheet "Data".' : 'The examples below are illustrations only, not official data. Do not copy them into the "Data" sheet.'],
    [],
    [id ? 'Kolom' : 'Column', id ? 'Wajib' : 'Required', id ? 'Format / keterangan' : 'Format / notes', id ? 'Contoh' : 'Example'],
    ...guide.map((g) => [g.key, g.required ? (id ? 'Ya' : 'Yes') : (id ? 'Tidak' : 'No'), g.format, g.example]),
  ];
  const guideWs = XLSX.utils.aoa_to_sheet(aoa);
  guideWs['!cols'] = [{ wch: 18 }, { wch: 8 }, { wch: 80 }, { wch: 26 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, dataWs, DATA_SHEET);
  XLSX.utils.book_append_sheet(wb, guideWs, GUIDE_SHEET);
  const ref = REF_FOR[dataset];
  if (ref === 'faculties') {
    const rows = (refs.faculties ?? []).slice().sort((a, b) => a.code.localeCompare(b.code));
    const ws = XLSX.utils.aoa_to_sheet([[id ? 'Kode fakultas' : 'Faculty code', id ? 'Nama fakultas' : 'Faculty name'], ...rows.map((r) => [r.code, r.name]), ...(rows.length ? [] : [[id ? '(Belum ada data master fakultas)' : '(No faculty master data yet)']])]);
    ws['!cols'] = [{ wch: 18 }, { wch: 50 }];
    XLSX.utils.book_append_sheet(wb, ws, REF_SHEETS.faculties[lang]);
  } else if (ref === 'programs') {
    const rows = (refs.programs ?? []).slice().sort((a, b) => a.code.localeCompare(b.code));
    const ws = XLSX.utils.aoa_to_sheet([[id ? 'Kode prodi' : 'Program code', id ? 'Nama program studi' : 'Program name', id ? 'Fakultas' : 'Faculty', id ? 'Jenjang' : 'Level'], ...rows.map((r) => [r.code, r.name, r.faculty, r.level]), ...(rows.length ? [] : [[id ? '(Belum ada data master program studi)' : '(No program master data yet)']])]);
    ws['!cols'] = [{ wch: 18 }, { wch: 46 }, { wch: 40 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, ws, REF_SHEETS.programs[lang]);
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}
