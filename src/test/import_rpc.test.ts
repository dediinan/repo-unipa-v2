// @vitest-environment node
// Uji integrasi RPC impor pada PostgreSQL nyata (PGlite): atomik, idempoten, hak akses, hitungan server.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const DEKAN = '00000000-0000-0000-0000-0000000000a2';
const KEY = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
let db: PGlite;

async function as(uid: string) { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`); }
const q = async <T,>(sql: string) => (await db.query<T>(sql)).rows;
const commit = (key: string, ds: string, rows: unknown[], errors: unknown[] = [], rejected = 0) =>
  q<{ r: { added: number; updated: number; unchanged: number; replayed: boolean; job_id: string } }>(
    `select commit_import('${key}', '${ds}', 'f.csv', '${JSON.stringify(rows).replace(/'/g, "''")}'::jsonb, ${rows.length + rejected}, ${rejected}, '${JSON.stringify(errors)}'::jsonb) as r`).then((x) => x[0].r);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync('tests/sql/supabase_stub.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0001_init_schema_rls.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0002_import_rpc.sql', 'utf8'));
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN}', 'admin@t.invalid'), ('${DEKAN}', 'dekan@t.invalid');
    update profiles set full_name = 'Admin Uji' where id = '${ADMIN}';
    insert into faculties (id, code, name) values ('f0000000-0000-0000-0000-00000000000a', 'FA', 'Fak A');
    insert into user_roles (user_id, role) values ('${ADMIN}', 'admin');
    insert into user_roles (user_id, role, faculty_id) values ('${DEKAN}', 'dekan', 'f0000000-0000-0000-0000-00000000000a');
  `);
});
afterAll(async () => { await db.close(); });

describe('commit_import', () => {
  it('hanya admin yang boleh mengimpor', async () => {
    await as(DEKAN);
    await expect(commit(KEY(1), 'faculties', [{ code: 'X', name: 'X' }])).rejects.toThrow(/tidak berwenang/);
    await as(ADMIN);
    expect(Number((await q<{ n: number }>('select count(*)::int n from faculties where code = \'X\''))[0].n)).toBe(0);
  });

  it('menghitung baru/ubah/tidak berubah di server dan menulis riwayat + nama pengunggah', async () => {
    await as(ADMIN);
    const a = await commit(KEY(2), 'programs', [
      { code: 'P1', name: 'Prodi 1', faculty_code: 'FA', level: 'S1' },
      { code: 'P2', name: 'Prodi 2', faculty_code: 'FA', level: '' },
    ], [{ row: 4, column: 'code', message: 'Nilai wajib kosong', severity: 'error' }], 1);
    expect(a).toMatchObject({ added: 2, updated: 0, unchanged: 0, replayed: false });
    const job = (await q<{ rows_rejected: number; rows_ok: number; uploaded_by_name: string; status: string }>('select * from import_jobs where id = \'' + a.job_id + '\''))[0];
    expect(job).toMatchObject({ rows_rejected: 1, rows_ok: 2, uploaded_by_name: 'Admin Uji', status: 'success' });
    expect((await q('select * from import_errors where job_id = \'' + a.job_id + '\'')).length).toBe(1);
    expect((await q<{ level: string }>("select level from programs where code='P2'"))[0].level).toBe('S1');

    const b = await commit(KEY(3), 'programs', [
      { code: 'P1', name: 'Prodi 1 (diubah)', faculty_code: 'FA', level: 'S1' },
      { code: 'P2', name: 'Prodi 2', faculty_code: 'FA', level: 'S1' },
      { code: 'P3', name: 'Prodi 3', faculty_code: 'FA', level: 'S2' },
    ]);
    expect(b).toMatchObject({ added: 1, updated: 1, unchanged: 1 });
  });

  it('retry dengan kunci idempotensi sama tidak menggandakan data maupun job', async () => {
    await as(ADMIN);
    const before = Number((await q<{ n: number }>('select count(*)::int n from programs'))[0].n);
    const jobsBefore = Number((await q<{ n: number }>('select count(*)::int n from import_jobs'))[0].n);
    const again = await commit(KEY(3), 'programs', [{ code: 'P9', name: 'Tidak boleh masuk', faculty_code: 'FA' }]);
    expect(again.replayed).toBe(true);
    expect(Number((await q<{ n: number }>('select count(*)::int n from programs'))[0].n)).toBe(before);
    expect(Number((await q<{ n: number }>('select count(*)::int n from import_jobs'))[0].n)).toBe(jobsBefore);
  });

  it('kegagalan di tengah batch membatalkan SELURUH impor (atomik); kegagalan dicatat terpisah', async () => {
    await as(ADMIN);
    const before = Number((await q<{ n: number }>('select count(*)::int n from programs'))[0].n);
    await expect(commit(KEY(4), 'programs', [
      { code: 'P10', name: 'Valid', faculty_code: 'FA' },
      { code: 'P11', name: 'Rujukan hilang', faculty_code: 'TIDAK-ADA' },
    ])).rejects.toThrow(/fakultas "TIDAK-ADA" tidak ditemukan/);
    expect(Number((await q<{ n: number }>('select count(*)::int n from programs'))[0].n)).toBe(before);
    expect(Number((await q<{ n: number }>("select count(*)::int n from programs where code = 'P10'"))[0].n)).toBe(0);
    const id = (await q<{ j: string }>(`select record_failed_import('programs', 'f.csv', 2, 0, 'fakultas tidak ditemukan', '[]'::jsonb) as j`))[0].j;
    expect((await q<{ status: string }>(`select status from import_jobs where id = '${id}'`))[0].status).toBe('failed');
    // retry dengan kunci yang sama setelah data diperbaiki → berhasil (kegagalan tidak dianggap replay)
    const ok = await commit(KEY(4), 'programs', [{ code: 'P10', name: 'Valid', faculty_code: 'FA' }]);
    expect(ok).toMatchObject({ added: 1, replayed: false });
  });

  it('konflik (pindah fakultas), tipe tanggal salah, dan dataset tak dikenal ditolak', async () => {
    await as(ADMIN);
    await db.exec(`reset role; insert into faculties (code, name) values ('FB', 'Fak B'); set role authenticated;`);
    await expect(commit(KEY(5), 'programs', [{ code: 'P1', name: 'x', faculty_code: 'FB' }])).rejects.toThrow(/konflik/);
    await expect(commit(KEY(6), 'accreditations', [{ program_code: 'P1', agency: 'L', rank: 'Baik', start_date: '2020-02-31', end_date: '', sk_number: '', renewal_status: '' }])).rejects.toThrow();
    await expect(commit(KEY(7), 'users', [])).rejects.toThrow(/tidak dikenal/);
  });

  it('akreditasi: tanggal kosong diterima; ulang = tidak berubah; ubah end_date = update', async () => {
    await as(ADMIN);
    const row = { program_code: 'P1', agency: 'L', rank: 'Baik', start_date: '', end_date: '', sk_number: 'SK1', renewal_status: '' };
    expect(await commit(KEY(8), 'accreditations', [row])).toMatchObject({ added: 1 });
    expect(await commit(KEY(9), 'accreditations', [row])).toMatchObject({ added: 0, unchanged: 1 });
    expect(await commit(KEY(10), 'accreditations', [{ ...row, end_date: '2030-01-01' }])).toMatchObject({ updated: 1 });
    expect((await q<{ renewal_status: string }>('select renewal_status from accreditations'))[0].renewal_status).toBe('none');
  });

  it('siswa & dosen: impor dan idempoten; NIM pindah prodi = konflik', async () => {
    await as(ADMIN);
    const s = [{ nim: '1', name: 'A', program_code: 'P1', status: '', entry_year: '2020' }];
    expect(await commit(KEY(11), 'students', s)).toMatchObject({ added: 1 });
    expect(await commit(KEY(12), 'students', s)).toMatchObject({ unchanged: 1 });
    await expect(commit(KEY(13), 'students', [{ ...s[0], program_code: 'P2' }])).rejects.toThrow(/konflik/);
    expect(await commit(KEY(14), 'lecturers', [{ nidn: 'D1', name: 'Dosen', program_code: 'P1' }])).toMatchObject({ added: 1 });
  });

  it('impor tercatat di audit_logs', async () => {
    await as(ADMIN);
    expect(Number((await q<{ n: number }>("select count(*)::int n from audit_logs where entity = 'import_jobs'"))[0].n)).toBeGreaterThan(3);
  });
});
