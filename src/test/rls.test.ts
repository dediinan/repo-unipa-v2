// @vitest-environment node
// Uji integrasi RLS pada PostgreSQL nyata (PGlite) memakai migrasi produksi + stub auth/storage.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const U = {
  admin: '00000000-0000-0000-0000-000000000001',
  dekanA: '00000000-0000-0000-0000-000000000002',
  kaprodiA1: '00000000-0000-0000-0000-000000000003',
  dosenA1: '00000000-0000-0000-0000-000000000004',
  norole: '00000000-0000-0000-0000-000000000005',
  pimpinan: '00000000-0000-0000-0000-000000000006',
};
let db: PGlite;

async function as(uid: string | null) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  if (uid) await db.exec('set role authenticated;');
}
const count = async (sql: string) => Number(((await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`)).rows[0]).n);
const fails = async (sql: string) => { try { await db.exec(sql); return false; } catch { return true; } };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(readFileSync('tests/sql/supabase_stub.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/0001_init_schema_rls.sql', 'utf8'));
  for (const [k, id] of Object.entries(U)) await db.exec(`insert into auth.users (id, email) values ('${id}', '${k}@t.invalid')`);
  await db.exec(`
    insert into faculties (id, code, name) values ('f0000000-0000-0000-0000-00000000000a','FA','Fak A'),('f0000000-0000-0000-0000-00000000000b','FB','Fak B');
    insert into programs (id, code, name, faculty_id) values
      ('a0000000-0000-0000-0000-0000000000a1','PA1','Prodi A1','f0000000-0000-0000-0000-00000000000a'),
      ('a0000000-0000-0000-0000-0000000000a2','PA2','Prodi A2','f0000000-0000-0000-0000-00000000000a'),
      ('a0000000-0000-0000-0000-0000000000b1','PB1','Prodi B1','f0000000-0000-0000-0000-00000000000b');
    insert into user_roles (user_id, role, faculty_id, program_id) values
      ('${U.admin}','admin',null,null),
      ('${U.pimpinan}','pimpinan',null,null),
      ('${U.dekanA}','dekan','f0000000-0000-0000-0000-00000000000a',null),
      ('${U.kaprodiA1}','kaprodi',null,'a0000000-0000-0000-0000-0000000000a1'),
      ('${U.dosenA1}','dosen',null,'a0000000-0000-0000-0000-0000000000a1');
    insert into students (nim, full_name, program_id) values ('1','a','a0000000-0000-0000-0000-0000000000a1'),('2','b','a0000000-0000-0000-0000-0000000000a2'),('3','c','a0000000-0000-0000-0000-0000000000b1');
    insert into accreditations (program_id, agency, rank, start_date, end_date) values
      ('a0000000-0000-0000-0000-0000000000a1','L','Baik','2020-01-01','2030-01-01'),
      ('a0000000-0000-0000-0000-0000000000b1','L','Baik','2020-01-01','2030-01-01');
    insert into documents (program_id, name, doc_type, storage_path, mime, size_bytes, uploaded_by) values
      ('a0000000-0000-0000-0000-0000000000b1','dok-b','sk','a0000000-0000-0000-0000-0000000000b1/x.pdf','application/pdf',10,'${U.admin}');
    insert into storage.objects (bucket_id, name) values ('accreditation-docs','a0000000-0000-0000-0000-0000000000b1/x.pdf');
  `);
});
afterAll(async () => { await db.close(); });

describe('RLS', () => {
  it('admin & pimpinan melihat seluruh universitas', async () => {
    await as(U.admin); expect(await count('select 1 from students')).toBe(3);
    await as(U.pimpinan); expect(await count('select 1 from students')).toBe(3);
  });
  it('dekan hanya melihat fakultasnya (tidak dapat membaca fakultas lain)', async () => {
    await as(U.dekanA);
    expect(await count('select 1 from students')).toBe(2);
    expect(await count('select 1 from faculties')).toBe(1);
    expect(await count("select 1 from students where nim = '3'")).toBe(0);
    expect(await count('select 1 from accreditations')).toBe(1);
    expect(await count('select 1 from documents')).toBe(0);
  });
  it('kaprodi hanya prodinya; dosen tidak membaca mahasiswa/dokumen tetapi melihat akreditasi prodinya', async () => {
    await as(U.kaprodiA1); expect(await count('select 1 from students')).toBe(1);
    await as(U.dosenA1);
    expect(await count('select 1 from students')).toBe(0);
    expect(await count('select 1 from lecturers')).toBe(0);
    expect(await count('select 1 from accreditations')).toBe(1);
    expect(await count('select 1 from documents')).toBe(0);
  });
  it('pengguna tanpa peran tidak melihat apa pun (gagal-tertutup)', async () => {
    await as(U.norole);
    for (const t of ['students', 'programs', 'faculties', 'accreditations', 'documents', 'audit_logs']) expect(await count(`select 1 from ${t}`)).toBe(0);
  });
  it('anon tidak dapat membaca', async () => {
    await db.exec(`reset role; set role anon;`);
    expect(await fails('select 1 from students')).toBe(true);
  });
  it('non-admin tidak dapat menulis akreditasi/ubah peran; pengguna tidak dapat menaikkan perannya', async () => {
    await as(U.dekanA);
    await db.exec(`update accreditations set rank='Unggul'`);
    await as(U.admin); expect(await count("select 1 from accreditations where rank='Unggul'")).toBe(0);
    await as(U.dekanA);
    expect(await fails(`update user_roles set role='admin' where user_id='${U.dekanA}'`) || (await count(`select 1 from user_roles where role='admin' and user_id='${U.dekanA}'`)) === 0).toBe(true);
    expect(await fails(`insert into user_roles (user_id, role) values ('${U.norole}','admin')`)).toBe(true);
  });
  it('admin tidak dapat mengubah peran dirinya sendiri', async () => {
    await as(U.admin);
    expect(await fails(`update user_roles set role='pimpinan' where user_id='${U.admin}'`)).toBe(true);
  });
  it('perubahan peran oleh admin tercatat di audit_logs; audit tidak dapat diubah/dihapus', async () => {
    await as(U.admin);
    await db.exec(`update user_roles set role='pimpinan' where user_id='${U.dosenA1}'`);
    await db.exec(`update user_roles set role='dosen' where user_id='${U.dosenA1}'`);
    expect(await count("select 1 from audit_logs where entity='user_roles' and action='update'")).toBeGreaterThanOrEqual(2);
    expect(await fails('delete from audit_logs')).toBe(true);
    expect(await fails("update audit_logs set action='x'")).toBe(true);
    expect(await fails("insert into audit_logs (action, entity) values ('fake','x')")).toBe(true);
    await as(U.dekanA); expect(await count('select 1 from audit_logs')).toBe(0);
  });
  it('kaprodi hanya dapat mengunggah dokumen untuk prodinya sendiri', async () => {
    await as(U.kaprodiA1);
    await db.exec(`insert into documents (program_id, name, doc_type, storage_path, mime, size_bytes, uploaded_by) values ('a0000000-0000-0000-0000-0000000000a1','ok','sk','a0000000-0000-0000-0000-0000000000a1/ok.pdf','application/pdf',10,'${U.kaprodiA1}')`);
    expect(await fails(`insert into documents (program_id, name, doc_type, storage_path, mime, size_bytes, uploaded_by) values ('a0000000-0000-0000-0000-0000000000b1','bad','sk','a0000000-0000-0000-0000-0000000000b1/bad.pdf','application/pdf',10,'${U.kaprodiA1}')`)).toBe(true);
    expect(await fails(`insert into documents (program_id, name, doc_type, storage_path, mime, size_bytes, uploaded_by) values ('a0000000-0000-0000-0000-0000000000a1','spoof','sk','a0000000-0000-0000-0000-0000000000a1/s.pdf','application/pdf',10,'${U.admin}')`)).toBe(true);
    await as(U.dosenA1);
    expect(await fails(`insert into documents (program_id, name, doc_type, storage_path, mime, size_bytes, uploaded_by) values ('a0000000-0000-0000-0000-0000000000a1','x','sk','a0000000-0000-0000-0000-0000000000a1/d.pdf','application/pdf',10,'${U.dosenA1}')`)).toBe(true);
  });
  it('objek Storage dokumen prodi lain tidak terbaca', async () => {
    await as(U.kaprodiA1); expect(await count("select 1 from storage.objects where bucket_id='accreditation-docs'")).toBe(0);
    await as(U.admin); expect(await count("select 1 from storage.objects where bucket_id='accreditation-docs'")).toBe(1);
    await db.exec('reset role');
    expect((await db.query<{ public: boolean }>("select public from storage.buckets where id='accreditation-docs'")).rows[0].public).toBe(false);
  });
  it('constraint kunci alami & cakupan peran', async () => {
    await db.exec('reset role');
    expect(await fails(`insert into accreditations (program_id, agency, rank, start_date) values ('a0000000-0000-0000-0000-0000000000a1','L','Baik','2020-01-01')`)).toBe(true);
    expect(await fails(`insert into user_roles (user_id, role) values ('${U.norole}','dekan')`)).toBe(true);
  });
});
