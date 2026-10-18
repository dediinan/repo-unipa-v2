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
