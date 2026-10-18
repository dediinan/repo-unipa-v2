import { act, render, waitFor } from '@testing-library/react';
import { SupabaseProvider } from '../lib/supabaseStore';
import { useStore, type Ctx } from '../lib/store';
import { ModeProvider } from '../lib/mode';
import { createFake, type FakeOpts } from './fakeSupabase';
import { validateRows, DATASETS } from '../lib/importer';

const ADMIN = 'u-admin', DEKAN = 'u-dekan', NEW = 'u-new', OFF = 'u-off';
const base = (extra: Partial<Record<string, Record<string, unknown>[]>> = {}): FakeOpts['tables'] => ({
  profiles: [
    { id: ADMIN, full_name: 'Admin Uji', email: 'admin@x.id', active: true }, { id: DEKAN, full_name: 'Dekan A', email: 'dekan@x.id', active: true },
    { id: NEW, full_name: '', email: 'new@x.id', active: true }, { id: OFF, full_name: 'Off', email: 'off@x.id', active: false },
  ],
  user_roles: [{ user_id: ADMIN, role: 'admin', faculty_id: null, program_id: null }, { user_id: DEKAN, role: 'dekan', faculty_id: 'fA', program_id: null }, { user_id: OFF, role: 'admin', faculty_id: null, program_id: null }],
  faculties: [{ id: 'fA', code: 'FA', name: 'Fak A' }],
  programs: [{ id: 'p1', code: 'P1', name: 'Prodi 1', faculty_id: 'fA', level: 'S1' }],
  students: [{ id: 's1', nim: '1', full_name: 'Budi', program_id: 'p1', status: 'active', entry_year: 2020 }],
  lecturers: [], documents: [],
  accreditations: [{ id: 'a1', program_id: 'p1', agency: 'L', rank: 'Baik', start_date: '2020-01-01', end_date: '2030-01-01', sk_number: 'SK1', renewal_status: 'none' }],
  import_jobs: [{ id: 'j1', file_name: 'a.csv', dataset: 'programs', uploaded_by_name: 'Admin Uji', created_at: '2026-01-01T00:00:00Z', status: 'success', rows_read: 2, rows_ok: 1, rows_rejected: 1, rows_added: 1, rows_updated: 0, rows_unchanged: 0 }],
  import_errors: [{ id: 1, job_id: 'j1', row_number: 3, column_name: 'code', message: 'kosong', severity: 'error' }],
  audit_logs: [{ id: 1, at: '2026-01-02T00:00:00Z', actor_id: ADMIN, action: 'update', entity: 'accreditations', entity_id: 'a1', detail: { old: { end_date: '2029-01-01', updated_at: 'x' }, new: { end_date: '2030-01-01', updated_at: 'y' } } }],
  ...extra,
});
const users = { 'admin@x.id': { id: ADMIN, password: 'pw-admin-123' }, 'dekan@x.id': { id: DEKAN, password: 'pw-dekan-123' }, 'new@x.id': { id: NEW, password: 'pw-new-12345' }, 'off@x.id': { id: OFF, password: 'pw-off-12345' } };

let ctx: Ctx;
function Probe() { ctx = useStore(); return null; }
async function mount(opts: FakeOpts | null, loggedInAs?: string) {
  const fake = opts ? createFake({ ...opts, session: loggedInAs ? { user: { id: loggedInAs, email: 'x' } } : null }) : null;
  render(<ModeProvider><SupabaseProvider client={fake ? fake.client : null} today="2026-10-18"><Probe /></SupabaseProvider></ModeProvider>);
  if (fake) await waitFor(() => expect(ctx.loading).toBe(false));
  return fake;
}

describe('SupabaseProvider (klien palsu)', () => {
  it('tanpa konfigurasi: autentikasi tidak tersedia, tidak ada pura-pura berhasil', async () => {
    await mount(null);
    expect(ctx.authAvailable).toBe(false); expect(ctx.user).toBeNull();
    expect(await ctx.signIn('a@b.id', 'x')).toMatch(/belum dikonfigurasi/);
  });

  it('login gagal → pesan generik (tidak membocorkan apakah surel terdaftar); login sukses → data dimuat dan dipetakan', async () => {
    await mount({ tables: base(), users });
    const m1 = await act(() => ctx.signIn('admin@x.id', 'salah')); expect(m1).toBe('Surel atau kata sandi salah, atau akun belum aktif.');
    const m2 = await act(() => ctx.signIn('tidakada@x.id', 'salah')); expect(m2).toBe(m1);
    expect(ctx.user).toBeNull();
    expect(await act(() => ctx.signIn('admin@x.id', 'pw-admin-123'))).toBeNull();
    await waitFor(() => expect(ctx.user?.role).toBe('admin'));
    expect(ctx.data.students[0]).toMatchObject({ nim: '1', name: 'Budi', entry_year: 2020 });
    expect(ctx.data.accreditations[0]).toMatchObject({ end_date: '2030-01-01', renewal_status: 'none' });
    expect(ctx.data.users).toHaveLength(4); expect(ctx.data.users.find((u) => u.id === NEW)?.role).toBeNull();
    expect(ctx.data.importJobs[0]).toMatchObject({ file_name: 'a.csv', uploaded_by: 'Admin Uji' }); expect(ctx.data.importJobs[0].errors[0]).toMatchObject({ row: 3, column: 'code' });
    expect(ctx.data.audit[0]).toMatchObject({ actor: 'Admin Uji', entity_id: 'a1', detail: 'end_date: "2029-01-01" → "2030-01-01"' });
    expect(ctx.isDemo).toBe(false);
  });

  it('akun tanpa peran / nonaktif → tanpa akses dan TIDAK memuat data apa pun (gagal-tertutup)', async () => {
    const f1 = (await mount({ tables: base() }, NEW))!;
    expect(ctx.noAccess).toBe('norole'); expect(ctx.user).toBeNull(); expect(ctx.data.students).toHaveLength(0);
    expect(f1.log.selects).not.toContain('students');
  });
  it('akun dinonaktifkan → noAccess inactive', async () => {
    const f = (await mount({ tables: base() }, OFF))!;
    expect(ctx.noAccess).toBe('inactive'); expect(f.log.selects).not.toContain('accreditations');
  });

  it('non-admin tidak meminta users/import_jobs/audit_logs', async () => {
    const f = (await mount({ tables: base() }, DEKAN))!;
    expect(ctx.user?.role).toBe('dekan'); expect(ctx.scope).toMatchObject({ all: false, facultyId: 'fA' });
    expect(f.log.selects).toContain('students'); expect(f.log.selects).not.toContain('import_jobs'); expect(f.log.selects).not.toContain('audit_logs');
    await expect(ctx.setUserActive('x', false)).rejects.toThrow(/Tidak berwenang/);
    await expect(ctx.updateAccreditation('a1', { rank: 'X' })).rejects.toThrow(/Tidak berwenang/);
  });

  it('memuat semua halaman (>1000 baris per tabel)', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => ({ id: `s${String(i).padStart(5, '0')}`, nim: String(i), full_name: `M${i}`, program_id: 'p1', status: 'active', entry_year: 2020 }));
    await mount({ tables: base({ students: many }) }, ADMIN);
    expect(ctx.data.students).toHaveLength(2500);
  });

  describe('impor', () => {
    const ctxFor = () => ctx.importContext();
    const validation = () => { const cols = DATASETS.programs.columns; return validateRows('programs', [['P2', 'Prodi 2', 'FA', 'S1'], ['', 'x', 'FA', 'S1']], Object.fromEntries(cols.map((c, i) => [c.key, i])), ctxFor()); };

    it('mengirim hanya baris valid + kunci idempotensi; hasil dari server', async () => {
      const f = (await mount({ tables: base(), rpc: { commit_import: () => ({ data: { job_id: 'j9', added: 1, updated: 0, unchanged: 0, replayed: false }, error: null }) } }, ADMIN))!;
      const v = validation();
      const job = await act(() => ctx.commitImport('programs', v, 'p.csv', 'key-1'));
      const call = f.log.rpc.find((c) => c.name === 'commit_import')!;
      expect(call.args).toMatchObject({ p_idempotency_key: 'key-1', p_dataset: 'programs', p_rows_read: 2, p_rows_rejected: 1 });
      expect((call.args.p_rows as unknown[]).length).toBe(1);
      expect(job).toMatchObject({ status: 'success', rows_added: 1, rows_rejected: 1 });
    });
    it('ditolak server → transaksi batal, kegagalan dicatat akurat (bukan sukses palsu)', async () => {
      const f = (await mount({ tables: base(), rpc: { commit_import: () => ({ data: null, error: { message: 'baris 1: fakultas "X" tidak ditemukan', code: 'P0001' } }) } }, ADMIN))!;
      const job = await act(() => ctx.commitImport('programs', validation(), 'p.csv', 'key-2'));
      expect(job.status).toBe('failed'); expect(job.rows_added).toBe(0); expect(job.failure_reason).toMatch(/fakultas/);
      expect(f.log.rpc.map((c) => c.name)).toContain('record_failed_import');
    });
    it('jaringan putus → hasil tidak diketahui: dilempar (bisa retry dengan kunci sama), TIDAK dicatat gagal', async () => {
      const f = (await mount({ tables: base(), rpc: { commit_import: () => ({ data: null, error: { message: 'TypeError: Failed to fetch' } }) } }, ADMIN))!;
      await expect(ctx.commitImport('programs', validation(), 'p.csv', 'key-3')).rejects.toThrow(/terhubung/);
      expect(f.log.rpc.map((c) => c.name)).not.toContain('record_failed_import');
    });
  });

  it('koreksi akreditasi: 0 baris berubah (RLS) → galat jelas, bukan sukses palsu', async () => {
    await mount({ tables: base(), denyUpdate: ['accreditations'] }, ADMIN);
    await expect(ctx.updateAccreditation('a1', { rank: 'Unggul' })).rejects.toThrow(/Tidak ada baris yang berubah/);
  });
  it('koreksi akreditasi berhasil → data dimuat ulang', async () => {
    await mount({ tables: base() }, ADMIN);
    await act(() => ctx.updateAccreditation('a1', { rank: 'Unggul' }));
    expect(ctx.data.accreditations[0].rank).toBe('Unggul');
  });

  describe('dokumen', () => {
    const file = new File(['%PDF-1.4'], 'SK Akreditasi.pdf', { type: 'application/pdf' });
    it('unggah ke bucket privat lalu catat metadata; path berawalan program_id', async () => {
      const f = (await mount({ tables: base() }, ADMIN))!;
      await act(() => ctx.addDocument({ name: 'SK', doc_type: 'sk', program_id: 'p1', accreditation_id: 'a1' }, file));
      expect(f.log.uploads[0]).toMatch(/^p1\/[^/]+-SK_Akreditasi\.pdf$/);
      expect(f.log.inserts[0]).toMatchObject({ table: 'documents', payload: { program_id: 'p1', uploaded_by: ADMIN, storage_path: f.log.uploads[0] } });
    });
    it('gagal simpan metadata → berkas yang sudah terunggah dihapus (tanpa berkas yatim)', async () => {
      const f = (await mount({ tables: base(), failInsert: { documents: { message: 'x', code: '42501' } } }, ADMIN))!;
      await expect(ctx.addDocument({ name: 'SK', doc_type: 'sk', program_id: 'p1', accreditation_id: null }, file)).rejects.toThrow(/Tidak berwenang/);
      expect(f.log.removed[0]).toEqual([f.log.uploads[0]]);
    });
    it('gagal unggah → metadata tidak ditulis', async () => {
      const f = (await mount({ tables: base(), uploadError: 'Payload too large' }, ADMIN))!;
      await expect(ctx.addDocument({ name: 'SK', doc_type: 'sk', program_id: 'p1', accreditation_id: null }, file)).rejects.toThrow();
      expect(f.log.inserts).toHaveLength(0);
    });
    it('buka dokumen: signed URL; ditolak bila storage menolak', async () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      await mount({ tables: base() }, ADMIN);
      await act(() => ctx.openDocument({ id: 'd', name: 'a.pdf', doc_type: 'sk', program_id: 'p1', accreditation_id: null, uploaded_at: '', uploaded_by: '', size: 1, mime: '', storage_path: 'p1/a.pdf' }, 'open'));
      expect(open).toHaveBeenCalledWith(expect.stringContaining('https://signed.test/p1/a.pdf'), '_blank', 'noopener');
      open.mockRestore();
    });
    it('buka dokumen ditolak storage → galat "ditolak"', async () => {
      await mount({ tables: base(), signedUrlError: true }, ADMIN);
      await expect(ctx.openDocument({ id: 'd', name: 'a.pdf', doc_type: 'sk', program_id: 'p9', accreditation_id: null, uploaded_at: '', uploaded_by: '', size: 1, mime: '', storage_path: 'p9/a.pdf' }, 'open')).rejects.toThrow(/ditolak/);
    });
  });

  describe('peran pengguna', () => {
    it('validasi cakupan di klien, tidak dapat mengubah diri sendiri, dan upsert payload benar', async () => {
      const f = (await mount({ tables: base() }, ADMIN))!;
      await expect(ctx.setUserRole(NEW, 'dekan', { faculty_id: null, program_id: null })).rejects.toThrow(/fakultas/i);
      await expect(ctx.setUserRole(NEW, 'kaprodi', { faculty_id: null, program_id: null })).rejects.toThrow(/program studi/i);
      await expect(ctx.setUserRole(ADMIN, 'dosen', { faculty_id: null, program_id: 'p1' })).rejects.toThrow(/sendiri/);
      await expect(ctx.setUserActive(ADMIN, false)).rejects.toThrow(/sendiri/);
      expect(f.log.upserts).toHaveLength(0);
      await act(() => ctx.setUserRole(NEW, 'kaprodi', { faculty_id: 'fA', program_id: 'p1' }));
      expect(f.log.upserts[0]).toMatchObject({ table: 'user_roles', payload: { user_id: NEW, role: 'kaprodi', faculty_id: null, program_id: 'p1' } });
      expect(ctx.data.users.find((u) => u.id === NEW)?.role).toBe('kaprodi');
    });
  });

  describe('tambah pengguna (admin)', () => {
    const nu = (o: Partial<Parameters<Ctx['addUser']>[0]> = {}) => ({ email: 'baru@x.id', name: ' Bu Baru ', password: 'rahasia123', confirm: 'rahasia123', role: 'kaprodi' as const, faculty_id: 'fA', program_id: 'p1', ...o });
    it('validasi di klien (surel, sandi min 8, konfirmasi sama, cakupan) sebelum memanggil server', async () => {
      const f = (await mount({ tables: base() }, ADMIN))!;
      await expect(ctx.addUser(nu({ email: 'salah' }))).rejects.toThrow(/Surel/);
      await expect(ctx.addUser(nu({ password: 'pendek', confirm: 'pendek' }))).rejects.toThrow(/minimal 8/);
      await expect(ctx.addUser(nu({ confirm: 'beda-beda-1' }))).rejects.toThrow(/Konfirmasi/);
      await expect(ctx.addUser(nu({ role: 'dekan', faculty_id: null }))).rejects.toThrow(/fakultas/i);
      await expect(ctx.addUser(nu({ role: 'dosen', program_id: null }))).rejects.toThrow(/program studi/i);
      expect(f.log.rpc.filter((c) => c.name === 'admin_create_user')).toHaveLength(0);
    });
    it('surel yang sama pada peran yang sama ditolak; peran berbeda / tanpa peran diarahkan ke Ubah peran', async () => {
      const f = (await mount({ tables: base() }, ADMIN))!;
      await expect(ctx.addUser(nu({ email: 'DEKAN@x.id', role: 'dekan', faculty_id: 'fA' }))).rejects.toThrow(/peran yang sama/);
      await expect(ctx.addUser(nu({ email: 'dekan@x.id', role: 'pimpinan' }))).rejects.toThrow(/Ubah peran/);
      await expect(ctx.addUser(nu({ email: 'new@x.id', role: 'pimpinan' }))).rejects.toThrow(/Ubah peran/);
      expect(f.log.rpc.filter((c) => c.name === 'admin_create_user')).toHaveLength(0);
    });
    it('memanggil RPC admin_create_user dengan argumen benar (surel dinormalkan) lalu memuat ulang; galat server ditampilkan', async () => {
      const f = (await mount({ tables: base(), rpc: { admin_create_user: () => ({ data: 'id-baru', error: null }) } }, ADMIN))!;
      await act(() => ctx.addUser(nu({ email: '  Baru@X.id ' })));
      expect(f.log.rpc.find((c) => c.name === 'admin_create_user')?.args).toEqual({ p_email: 'baru@x.id', p_name: 'Bu Baru', p_password: 'rahasia123', p_role: 'kaprodi', p_faculty: null, p_program: 'p1' });
      const g = (await mount({ tables: base(), rpc: { admin_create_user: () => ({ data: null, error: { message: 'tidak berwenang', code: '42501' } }) } }, ADMIN))!;
      await expect(ctx.addUser(nu())).rejects.toThrow(/berwenang/);
      expect(g.log.rpc).toHaveLength(1);
    });
    it('non-admin tidak dapat menambah pengguna', async () => {
      const f = (await mount({ tables: base() }, DEKAN))!;
      await expect(ctx.addUser(nu())).rejects.toThrow(/berwenang/);
      expect(f.log.rpc.filter((c) => c.name === 'admin_create_user')).toHaveLength(0);
    });
  });

  describe('ubah kode data akademik', () => {
    const prog = (code: string) => ({ code, name: 'Prodi 1', faculty_code: 'FA', level: 'S1' });
    it('mengganti kode memperbarui baris yang sama (bukan menambah baris baru)', async () => {
      const f = (await mount({ tables: base() }, ADMIN))!;
      const r = await act(() => ctx.upsertRecord('programs', prog('P1-BARU'), 'P1'));
      expect(r).toEqual({ ok: true });
      expect(f.tables.programs).toHaveLength(1);
      expect(f.tables.programs[0]).toMatchObject({ id: 'p1', code: 'P1-BARU' });
      expect(f.log.upserts.filter((u) => u.table === 'programs')).toHaveLength(0);
      expect(ctx.data.programs[0].code).toBe('P1-BARU');
    });
    it('kode yang sudah dipakai data lain ditolak dan tidak ada yang berubah', async () => {
      const f = (await mount({ tables: base({ programs: [{ id: 'p1', code: 'P1', name: 'Prodi 1', faculty_id: 'fA', level: 'S1' }, { id: 'p2', code: 'P2', name: 'Prodi 2', faculty_id: 'fA', level: 'S1' }] }) }, ADMIN))!;
      const r = await act(() => ctx.upsertRecord('programs', prog('P2'), 'P1'));
      expect(r).toMatchObject({ ok: false });
      expect((r as { errors: string[] }).errors[0]).toMatch(/sudah dipakai/);
      expect(f.tables.programs.map((x) => x.code)).toEqual(['P1', 'P2']);
    });
  });

  it('audit ekspor lewat RPC log_export; aksi lain tidak dikirim', async () => {
    const f = (await mount({ tables: base() }, ADMIN))!;
    await act(() => ctx.logAudit('export', 'students', 'f.csv; 3 baris'));
    await act(() => ctx.logAudit('lain', 'students', 'x'));
    expect(f.log.rpc.filter((c) => c.name === 'log_export')).toHaveLength(1);
  });
  it('logout → signOut dan status dibersihkan', async () => {
    const f = (await mount({ tables: base() }, ADMIN))!;
    await act(() => ctx.logout());
    expect(f.log.signedOut).toBe(1); await waitFor(() => expect(ctx.user).toBeNull()); expect(ctx.data.students).toHaveLength(0);
  });
  it('PASSWORD_RECOVERY menandai mode pemulihan', async () => {
    const f = (await mount({ tables: base() }))!;
    act(() => f.emit('PASSWORD_RECOVERY', null));
    await waitFor(() => expect(ctx.recovery).toBe(true));
    expect(await act(() => ctx.setNewPassword('kata-sandi-baru-123'))).toBeNull();
    await waitFor(() => expect(ctx.recovery).toBe(false));
  });

  describe('lupa kata sandi', () => {
    it('sukses → null dan redirectTo ke /atur-ulang-sandi di origin saat ini', async () => {
      const f = (await mount({ tables: base() }))!;
      expect(await act(() => ctx.sendReset(' admin@x.id '))).toBeNull();
      expect(f.log.resets[0]).toMatchObject({ email: 'admin@x.id', o: { redirectTo: `${window.location.origin}/atur-ulang-sandi` } });
    });
    it('batas kirim surel → pesan jelas (bukan "terkirim" palsu)', async () => {
      await mount({ tables: base(), resetError: { message: 'email rate limit exceeded', status: 429, code: 'over_email_send_rate_limit' } });
      expect(await act(() => ctx.sendReset('a@x.id'))).toMatch(/Terlalu banyak permintaan/);
    });
    it('gagal kirim di server (mis. SMTP) → galat ditampilkan', async () => {
      await mount({ tables: base(), resetError: { message: 'Error sending recovery email', status: 500 } });
      expect(await act(() => ctx.sendReset('a@x.id'))).toMatch(/tidak dapat dikirim.*Error sending recovery email/);
    });
  });
});
