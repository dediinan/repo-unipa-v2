// @vitest-environment node
// Uji PostgreSQL nyata (PGlite): Admin menambah pengguna; pendaftaran menunggu otomatis berlaku saat akun dibuat.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const ADMIN = '00000000-0000-0000-0000-000000000001';
const KAPRODI = '00000000-0000-0000-0000-000000000003';
const EXIST = '00000000-0000-0000-0000-000000000009';
const FA = 'f0000000-0000-0000-0000-00000000000a';
const PA1 = 'a0000000-0000-0000-0000-0000000000a1';
let db: PGlite;
async function as(uid: string | null) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  if (uid) await db.exec('set role authenticated;');
}
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows;
const fails = async (sql: string) => { try { await db.exec(sql); return false; } catch { return true; } };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync('tests/sql/supabase_stub.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0001_init_schema_rls.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0003_user_invites.sql', 'utf8'));
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN}','admin@t.invalid'),('${KAPRODI}','kaprodi@t.invalid'),('${EXIST}','ada@t.invalid');
    insert into faculties (id, code, name) values ('${FA}','FA','Fak A');
    insert into programs (id, code, name, faculty_id) values ('${PA1}','PA1','Prodi A1','${FA}');
    insert into user_roles (user_id, role, faculty_id, program_id) values ('${ADMIN}','admin',null,null),('${KAPRODI}','kaprodi',null,'${PA1}');
  `);
});
afterAll(async () => { await db.close(); });

describe('admin_add_user', () => {
  it('non-admin ditolak dan tidak dapat membaca/menulis pendaftaran', async () => {
    await as(KAPRODI);
    expect(await fails(`select admin_add_user('x@t.invalid','X','pimpinan',null,null)`)).toBe(true);
    expect(await fails(`insert into user_invites (email, role) values ('y@t.invalid','pimpinan')`)).toBe(true);
    expect(await one(`select 1 from user_invites`)).toHaveLength(0);
  });
  it('validasi: surel salah, cakupan wajib sesuai peran', async () => {
    await as(ADMIN);
    expect(await fails(`select admin_add_user('bukan-surel','X','pimpinan',null,null)`)).toBe(true);
    expect(await fails(`select admin_add_user('d@t.invalid','D','dekan',null,null)`)).toBe(true);
    expect(await fails(`select admin_add_user('k@t.invalid','K','kaprodi',null,null)`)).toBe(true);
  });
  it('akun sudah ada: peran langsung berlaku (assigned); mengubah diri sendiri ditolak', async () => {
    await as(ADMIN);
    const r = await one<{ admin_add_user: string }>(`select admin_add_user('ADA@t.invalid','Pak Ada','dekan','${FA}',null)`);
    expect(r[0].admin_add_user).toBe('assigned');
    expect((await one<{ role: string }>(`select role from user_roles where user_id='${EXIST}'`))[0].role).toBe('dekan');
    expect(await fails(`select admin_add_user('admin@t.invalid','A','pimpinan',null,null)`)).toBe(true);
  });
  it('akun belum ada: menunggu (pending), lalu otomatis berlaku saat akun dibuat; tanpa pendaftaran tetap tanpa peran', async () => {
    await as(ADMIN);
    const r = await one<{ admin_add_user: string }>(`select admin_add_user(' Baru@T.invalid ','Bu Baru','kaprodi',null,'${PA1}')`);
    expect(r[0].admin_add_user).toBe('pending');
    expect(await one(`select 1 from user_invites where email='baru@t.invalid'`)).toHaveLength(1);
    await as(null);
    await db.exec(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000aa','baru@t.invalid'),('00000000-0000-0000-0000-0000000000bb','asing@t.invalid')`);
    await as(ADMIN);
    const ur = await one<{ role: string; program_id: string }>(`select role, program_id from user_roles where user_id='00000000-0000-0000-0000-0000000000aa'`);
    expect(ur).toEqual([{ role: 'kaprodi', program_id: PA1 }]);
    expect((await one<{ full_name: string }>(`select full_name from profiles where id='00000000-0000-0000-0000-0000000000aa'`))[0].full_name).toBe('Bu Baru');
    expect(await one(`select 1 from user_invites`)).toHaveLength(0);
    expect(await one(`select 1 from user_roles where user_id='00000000-0000-0000-0000-0000000000bb'`)).toHaveLength(0);
  });
  it('pendaftaran tercatat di audit log', async () => {
    await as(ADMIN);
    expect((await one<{ n: number }>(`select count(*)::int n from audit_logs where entity='user_invites'`))[0].n).toBeGreaterThan(0);
  });
});
