// @vitest-environment node
// PostgreSQL nyata (PGlite + pgcrypto): Admin membuat akun beserta kata sandi dan peran; surel tidak boleh ganda.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const ADMIN = '00000000-0000-0000-0000-000000000001';
const KAPRODI = '00000000-0000-0000-0000-000000000003';
const NOROLE = '00000000-0000-0000-0000-000000000009';
const FA = 'f0000000-0000-0000-0000-00000000000a';
const PA1 = 'a0000000-0000-0000-0000-0000000000a1';
let db: PGlite;
async function as(uid: string | null) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  if (uid) await db.exec('set role authenticated;');
}
const rows = async <T,>(sql: string) => (await db.query<T>(sql)).rows;
const create = (email: string, name: string, pw: string, role: string, fac: string | null, prog: string | null) =>
  rows<{ admin_create_user: string }>(`select admin_create_user('${email}','${name}','${pw}','${role}',${fac ? `'${fac}'` : 'null'},${prog ? `'${prog}'` : 'null'})`);

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec('create schema extensions;');
  await db.exec(readFileSync('tests/sql/supabase_stub.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0001_init_schema_rls.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0003_user_invites.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0004_admin_create_user.sql', 'utf8'));
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN}','admin@t.invalid'),('${KAPRODI}','kaprodi@t.invalid'),('${NOROLE}','norole@t.invalid');
    insert into faculties (id, code, name) values ('${FA}','FA','Fak A');
    insert into programs (id, code, name, faculty_id) values ('${PA1}','PA1','Prodi A1','${FA}');
    insert into user_roles (user_id, role, faculty_id, program_id) values ('${ADMIN}','admin',null,null),('${KAPRODI}','kaprodi',null,'${PA1}');
  `);
});
afterAll(async () => { await db.close(); });

describe('admin_create_user', () => {
  it('non-admin ditolak', async () => {
    await as(KAPRODI);
    await expect(create('x@t.invalid', 'X', 'rahasia123', 'pimpinan', null, null)).rejects.toThrow(/berwenang/);
  });
  it('validasi surel, panjang kata sandi, dan cakupan sesuai peran', async () => {
    await as(ADMIN);
    await expect(create('bukan-surel', 'X', 'rahasia123', 'pimpinan', null, null)).rejects.toThrow(/surel/);
    await expect(create('a@t.invalid', 'X', 'pendek', 'pimpinan', null, null)).rejects.toThrow(/8 karakter/);
    await expect(create('a@t.invalid', 'X', 'rahasia123', 'dekan', null, null)).rejects.toThrow(/fakultas/);
    await expect(create('a@t.invalid', 'X', 'rahasia123', 'dosen', null, null)).rejects.toThrow(/program studi/);
  });
  it('membuat akun: kata sandi di-hash (bukan teks biasa), terkonfirmasi, peran dan nama berlaku, pendaftaran terpakai', async () => {
    await as(ADMIN);
    const id = (await create(' Baru@T.invalid ', 'Bu Baru', 'rahasia123', 'kaprodi', null, PA1))[0].admin_create_user;
    await as(null);
    const u = (await rows<{ email: string; pw: string; ok: boolean; conf: boolean }>(`select email, encrypted_password pw, extensions.crypt('rahasia123', encrypted_password) = encrypted_password ok, email_confirmed_at is not null conf from auth.users where id='${id}'`))[0];
    expect(u).toMatchObject({ email: 'baru@t.invalid', ok: true, conf: true });
    expect(u.pw).not.toContain('rahasia123');
    expect((await rows<{ ok: boolean }>(`select extensions.crypt('salah-salah', encrypted_password) = encrypted_password ok from auth.users where id='${id}'`))[0].ok).toBe(false);
    expect(await rows(`select 1 from auth.identities where user_id='${id}' and provider='email'`)).toHaveLength(1);
    expect(await rows(`select role, program_id from user_roles where user_id='${id}'`)).toEqual([{ role: 'kaprodi', program_id: PA1 }]);
    expect((await rows<{ full_name: string }>(`select full_name from profiles where id='${id}'`))[0].full_name).toBe('Bu Baru');
    expect(await rows(`select 1 from user_invites`)).toHaveLength(0);
  });
  it('surel yang sama pada peran yang sama ditolak (huruf besar/kecil tidak berpengaruh)', async () => {
    await as(ADMIN);
    await expect(create('BARU@t.invalid', 'Dobel', 'rahasia123', 'kaprodi', null, PA1)).rejects.toThrow(/peran yang sama/);
    await expect(create('kaprodi@t.invalid', 'Dobel', 'rahasia123', 'kaprodi', null, PA1)).rejects.toThrow(/peran yang sama/);
  });
  it('surel yang sudah ada pada peran berbeda / tanpa peran juga ditolak dan menunjuk "Ubah peran"; tidak ada sisa data', async () => {
    await as(ADMIN);
    await expect(create('baru@t.invalid', 'X', 'rahasia123', 'dosen', null, PA1)).rejects.toThrow(/Ubah peran/);
    await expect(create('norole@t.invalid', 'X', 'rahasia123', 'pimpinan', null, null)).rejects.toThrow(/Ubah peran/);
    await as(null);
    expect(await rows(`select 1 from user_invites`)).toHaveLength(0);
    expect(await rows(`select 1 from auth.users where lower(email)='baru@t.invalid'`)).toHaveLength(1);
  });
  it('tercatat di audit log tanpa kata sandi', async () => {
    await as(null);
    const a = await rows<{ d: string }>(`select detail::text d from audit_logs`);
    expect(a.length).toBeGreaterThan(0);
    expect(a.some((r) => r.d.includes('rahasia123'))).toBe(false);
  });
});
