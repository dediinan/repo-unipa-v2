import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../lib/i18n';
import i18n from '../lib/i18n';
import App from '../App';

const TODAY = '2026-10-18';
// Mode demo hanya ada pada build uji dan tidak punya tombol di halaman masuk: sesi uji disemai lewat sessionStorage.
const DEMO_IDS: [RegExp, string][] = [[/Dosen/, 'u-dosen'], [/Dekan/, 'u-dekan'], [/Ketua|Kaprodi/, 'u-kaprodi'], [/Pimpinan/, 'u-pimpinan'], [/Admin/, 'u-admin']];
async function loginAs(label: RegExp) {
  const id = DEMO_IDS.find(([re]) => re.source === label.source || re.test(label.source))?.[1] ?? 'u-admin';
  sessionStorage.setItem('unipa.mode', 'demo'); sessionStorage.setItem('unipa.demoUser', id);
  window.history.pushState({}, '', '/');
  return render(<App today={TODAY} />);
}
beforeEach(async () => { sessionStorage.clear(); localStorage.clear(); await i18n.changeLanguage('id'); });

describe('akses dan cakupan (UI)', () => {
  it('tanpa login diarahkan ke halaman masuk; tombol produksi nonaktif dengan alasan', async () => {
    window.history.pushState({}, '', '/akreditasi');
    render(<App today={TODAY} />);
    expect(await screen.findByText(/Autentikasi produksi belum dikonfigurasi/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();
  });

  it('build produksi (tanpa flag uji) tidak menampilkan mode demo di halaman masuk', async () => {
    vi.stubEnv('VITE_ENABLE_DEMO', 'false');
    window.history.pushState({}, '', '/masuk');
    render(<App today={TODAY} />);
    expect(await screen.findByRole('button', { name: 'Masuk' })).toBeInTheDocument();
    expect(screen.queryByTestId('demo-entry')).not.toBeInTheDocument();
    expect(screen.queryByText(/Data Simulasi/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Masuk sebagai/ })).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });

  it('halaman masuk: merek DASHBOARD UNIPA, logo UNIPA, judul "Masuk dengan email UNIPA", tanpa kalimat status koneksi', async () => {
    window.history.pushState({}, '', '/masuk');
    render(<App today={TODAY} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'DASHBOARD UNIPA' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Masuk dengan email UNIPA' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Logo Universitas Papua' })).toHaveAttribute('src', '/logo-unipa.png');
    expect(screen.queryByText(/Terhubung ke Supabase/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Masuk dengan akun yang dibuat Admin/)).not.toBeInTheDocument();
  });

  it('dosen membuka /impor lewat URL langsung -> ditolak, menu admin tidak ada', async () => {
    await loginAs(/Dosen/);
    expect(await screen.findByText(/Sebagai dosen/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Impor Excel/ })).not.toBeInTheDocument();
    // navigasi URL langsung
    window.history.pushState({}, '', '/impor');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByTestId('no-permission')).toBeInTheDocument();
    window.history.pushState({}, '', '/pengguna'); window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByTestId('no-permission')).toBeInTheDocument();
  });

  it('dekan hanya melihat fakultasnya di dashboard (3 prodi, bukan 8)', async () => {
    await loginAs(/Dekan/);
    expect(await screen.findByTestId('kpi-programs')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-faculties')).toHaveTextContent('1');
    expect(screen.getByText(/Fakultas Simulasi A/)).toBeInTheDocument();
  });

  it('admin melihat seluruh universitas, KPI sesuai data demo, dan pengalih bahasa mengubah UI', async () => {
    await loginAs(/Admin Akademik/);
    expect(await screen.findByTestId('kpi-programs')).toHaveTextContent('8');
    expect(screen.getByTestId('kpi-expired')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-expiring')).toHaveTextContent('3');
    expect(screen.getByTestId('kpi-incomplete')).toHaveTextContent('1');
    await userEvent.selectOptions(screen.getByLabelText(/Bahasa/), 'en');
    await waitFor(() => expect(screen.getAllByText('Accreditation Monitoring').length).toBeGreaterThan(0));
    expect(screen.getByText('Active students')).toBeInTheDocument();
  });

  it('monitoring akreditasi: status teks+indikator, filter, dan urutan dari tanggal akhir terdekat', async () => {
    await loginAs(/Admin Akademik/);
    await userEvent.click(await screen.findByRole('link', { name: /Monitoring Akreditasi/ }));
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Prodi Simulasi C2'); // -200 hari paling awal
    expect(within(table).getAllByTestId('status-incomplete').length).toBe(1);
    await userEvent.selectOptions(screen.getByLabelText('Status masa berlaku'), 'expired');
    expect(within(await screen.findByRole('table')).getAllByRole('row').length - 1).toBe(2);
  });
});

describe('template impor per dataset', () => {
  it('tombol unduh dan petunjuk kolom berganti sesuai dataset yang dipilih; berkas yang diunduh sesuai', async () => {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/impor'); window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByTestId('tpl-xlsx')).toHaveTextContent('Template Excel: Program studi');
    expect(screen.queryByTestId('tpl-csv')).not.toBeInTheDocument();
    expect(screen.queryByText(/Template CSV/)).not.toBeInTheDocument();
    const guide = () => screen.getByTestId('template-guide');
    expect(within(guide()).getByText('faculty_code')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Jenis dataset'), 'students');
    expect(screen.getByTestId('tpl-xlsx')).toHaveTextContent('Template Excel: Mahasiswa');
    expect(within(guide()).getByText('nim')).toBeInTheDocument();
    expect(within(guide()).queryByText('faculty_code')).not.toBeInTheDocument();

    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x';
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
    await userEvent.click(screen.getByTestId('tpl-xlsx'));
    expect(names).toEqual(['template_students.xlsx']);
    click.mockRestore();
  });
});

describe('tambah pengguna (admin, UI)', () => {
  it('daftar menampilkan semua pengguna dengan surel dan peran; formulir: sandi 2x, tampil/sembunyi, surel ganda ditolak', async () => {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/pengguna'); window.dispatchEvent(new PopStateEvent('popstate'));
    const table = await screen.findByTestId('user-table');
    expect(within(table).getByText('dekan.a@simulasi.invalid')).toBeInTheDocument();
    expect(within(table).getAllByText('Dosen').length).toBeGreaterThan(0);
    const n = within(table).getAllByRole('row').length - 1;
    expect(screen.getByTestId('user-count')).toHaveTextContent(`${n} pengguna`);
    await userEvent.type(screen.getByRole('searchbox'), 'kaprodi.a1');
    expect(screen.getByTestId('user-count')).toHaveTextContent('1 pengguna');
    await userEvent.clear(screen.getByRole('searchbox'));

    await userEvent.click(screen.getByTestId('add-user'));
    const dlg = await screen.findByRole('dialog');
    const save = within(dlg).getByRole('button', { name: 'Simpan pengguna' });
    expect(save).toBeDisabled();
    const pw = within(dlg).getByLabelText('Kata sandi'), pw2 = within(dlg).getByLabelText('Ulangi kata sandi');
    expect(pw).toHaveAttribute('type', 'password'); expect(pw2).toHaveAttribute('type', 'password');
    await userEvent.type(pw, 'rahasia123');
    await userEvent.type(pw2, 'rahasia124');
    expect(within(dlg).getByText('Kata sandi tidak sama.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Tampilkan kata sandi' }));
    expect(pw).toHaveAttribute('type', 'text'); expect(pw2).toHaveAttribute('type', 'text');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Sembunyikan kata sandi' }));
    expect(pw).toHaveAttribute('type', 'password');
    await userEvent.clear(pw2); await userEvent.type(pw2, 'rahasia123');

    await userEvent.type(within(dlg).getByLabelText('Surel'), 'dosen.a1@simulasi.invalid');
    await userEvent.selectOptions(within(dlg).getByLabelText('Peran'), 'dosen');
    await userEvent.selectOptions(within(dlg).getByLabelText('Program studi'), 'prog-A1');
    expect(within(dlg).getByText(/sudah terdaftar \(Dosen\)/)).toBeInTheDocument(); // surel sama pada peran sama
    expect(save).toBeDisabled();

    await userEvent.clear(within(dlg).getByLabelText('Surel'));
    await userEvent.type(within(dlg).getByLabelText('Surel'), 'baru@unipa.test');
    await userEvent.type(within(dlg).getByLabelText('Nama lengkap'), 'Bu Baru');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(screen.getByTestId('user-count')).toHaveTextContent(`${n + 1} pengguna`));
    expect(within(screen.getByTestId('user-table')).getByText('baru@unipa.test')).toBeInTheDocument();
  });
});

describe('grafik data akreditasi dan akademik', () => {
  it('halaman akreditasi menampilkan grafik status/peringkat/tahun/fakultas; tampilan tabel setara dan mengikuti filter', async () => {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/akreditasi'); window.dispatchEvent(new PopStateEvent('popstate'));
    const status = await screen.findByTestId('chart-acc-status');
    expect(within(status).getByText('Status masa berlaku akreditasi')).toBeInTheDocument();
    for (const id of ['chart-acc-rank', 'chart-acc-year', 'chart-acc-faculty']) expect(screen.getByTestId(id)).toBeInTheDocument();
    await userEvent.click(within(status).getByRole('button', { name: 'Lihat tabel' }));
    const tbl = within(status).getByRole('table');
    const total = within(tbl).getAllByRole('row').slice(1).reduce((n, r) => n + Number(within(r).getAllByRole('cell')[1].textContent), 0);
    expect(total).toBeGreaterThan(0);
    await userEvent.selectOptions(screen.getByLabelText('Status masa berlaku'), 'expired');
    const after = within(screen.getByTestId('chart-acc-status')).getAllByRole('row').slice(1);
    const only = after.filter((r) => Number(within(r).getAllByRole('cell')[1].textContent) > 0);
    expect(only).toHaveLength(1); expect(only[0]).toHaveTextContent(/Kedaluwarsa|Expired/i);
  });
  it('halaman data akademik: grafik berganti sesuai tab', async () => {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/akademik'); window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByTestId('chart-prog-level')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Mahasiswa' }));
    expect(await screen.findByTestId('chart-stud-status')).toBeInTheDocument();
    expect(screen.getByTestId('chart-stud-year')).toBeInTheDocument();
    expect(screen.queryByTestId('chart-prog-level')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Dosen' }));
    expect(await screen.findByTestId('chart-lec-prog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Fakultas' }));
    expect(await screen.findByTestId('chart-fac-prog')).toBeInTheDocument();
  });
});

describe('template Excel memuat kode master terbaru', () => {
  it('unduhan template mahasiswa dan program studi berisi sheet kode dari master data saat itu', async () => {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/impor'); window.dispatchEvent(new PopStateEvent('popstate'));
    const blobs: Blob[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => { blobs.push(b); return 'blob:x'; };
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
    const read = (b: Blob) => new Promise<ArrayBuffer>((res) => { const r = new FileReader(); r.onload = () => res(r.result as ArrayBuffer); r.readAsArrayBuffer(b); });
    const { parseWorkbook } = await import('../lib/importer');

    await userEvent.selectOptions(await screen.findByLabelText('Jenis dataset'), 'students');
    await userEvent.click(screen.getByTestId('tpl-xlsx'));
    const stud = parseWorkbook(await read(blobs[0]));
    const progSheet = stud.find((s) => s.name === 'Kode Prodi')!;
    expect(progSheet.rows[0]).toEqual(['Kode prodi', 'Nama program studi', 'Fakultas', 'Jenjang']);
    expect(progSheet.rows.length).toBeGreaterThan(2);
    expect(progSheet.rows.slice(1).map((r) => r[1])).toContain('Prodi Simulasi A1');

    await userEvent.selectOptions(screen.getByLabelText('Jenis dataset'), 'programs');
    await userEvent.click(screen.getByTestId('tpl-xlsx'));
    const prog = parseWorkbook(await read(blobs[1]));
    const fac = prog.find((s) => s.name === 'Kode Fakultas')!;
    expect(fac.rows[0]).toEqual(['Kode fakultas', 'Nama fakultas']);
    expect(fac.rows.slice(1).map((r) => r[1])).toContain('Fakultas Simulasi A');
    vi.restoreAllMocks();
  });
});

describe('ubah kode data akademik (UI)', () => {
  it('kode dapat diubah; ada konfirmasi sebelum tersimpan; kode ganda ditolak', async () => {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/akademik'); window.dispatchEvent(new PopStateEvent('popstate'));
    const table = await screen.findByRole('table');
    const row0 = within(table).getAllByRole('row')[1];
    const oldCode = within(row0).getAllByRole('cell')[0].textContent!;
    const second = within(within(table).getAllByRole('row')[2]).getAllByRole('cell')[0].textContent!;
    await userEvent.click(within(row0).getByRole('button', { name: /Ubah/ }));
    let dlg = await screen.findByRole('dialog');
    const code = within(dlg).getByLabelText(/^Kode/);
    expect(code).not.toHaveAttribute('readonly');
    await userEvent.clear(code); await userEvent.type(code, second);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    await userEvent.click(within(await screen.findAllByRole('dialog').then((d) => d[d.length - 1])).getByRole('button', { name: 'Konfirmasi' }));
    expect(await screen.findByText(/sudah dipakai data lain/)).toBeInTheDocument();
    dlg = screen.getAllByRole('dialog')[0];
    await userEvent.clear(within(dlg).getByLabelText(/^Kode/)); await userEvent.type(within(dlg).getByLabelText(/^Kode/), 'KODE-BARU-1');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    expect(within(screen.getByRole('table')).queryByText('KODE-BARU-1')).not.toBeInTheDocument(); // belum tersimpan sebelum konfirmasi
    await userEvent.click(within(await screen.findAllByRole('dialog').then((d) => d[d.length - 1])).getByRole('button', { name: 'Konfirmasi' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getByText('KODE-BARU-1')).toBeInTheDocument());
    expect(within(screen.getByRole('table')).queryByText(oldCode)).not.toBeInTheDocument();
  });
});

describe('tanggal akreditasi DD/MM/YYYY', () => {
  async function openEdit() {
    await loginAs(/Admin/);
    window.history.pushState({}, '', '/akreditasi'); window.dispatchEvent(new PopStateEvent('popstate'));
    const table = await screen.findByRole('table');
    await userEvent.click(within(within(table).getAllByRole('row')[1]).getByRole('button', { name: /Detail/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Koreksi data/ }));
    return screen.getByRole('dialog');
  }
  it('diketik/dipilih dalam DD/MM/YYYY, tersimpan sebagai tanggal yang sama, tampil DD/MM/YYYY; tanggal salah ditolak', async () => {
    const dlg = await openEdit();
    const start = within(dlg).getByLabelText(/^Mulai/); const end = within(dlg).getByLabelText(/^Berakhir/);
    expect(start).toHaveAttribute('placeholder', 'DD/MM/YYYY');
    await userEvent.clear(start); await userEvent.type(start, '15012024');
    expect(start).toHaveValue('15/01/2024');
    await userEvent.clear(end); await userEvent.type(end, '31022029'); // 31 Feb tidak ada
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    expect(await within(dlg).findByText(/Tanggal tidak valid \(DD\/MM\/YYYY\)/)).toBeInTheDocument();
    // pilih lewat kalender (input tanggal bawaan peramban)
    const native = within(dlg).getByTestId('e-end-native') as HTMLInputElement;
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(native, { target: { value: '2029-01-14' } });
    expect(end).toHaveValue('14/01/2029');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    await userEvent.click(within(await screen.findAllByRole('dialog').then((d) => d[d.length - 1])).getByRole('button', { name: 'Konfirmasi' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByText('15/01/2024').length).toBeGreaterThan(0));
    expect(within(screen.getByRole('table')).getAllByText('14/01/2029').length).toBeGreaterThan(0);
  });
  it('kolom dapat dikosongkan', async () => {
    const dlg = await openEdit();
    const start = within(dlg).getByLabelText(/^Mulai/);
    await userEvent.clear(start);
    expect(start).toHaveValue('');
  });
});
