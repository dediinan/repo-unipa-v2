import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../lib/i18n';
import i18n from '../lib/i18n';
import App from '../App';

const TODAY = '2026-10-18';
async function loginAs(label: RegExp) {
  window.history.pushState({}, '', '/masuk');
  const view = render(<App today={TODAY} />);
  await userEvent.click(await screen.findByRole('button', { name: label }));
  return view;
}
beforeEach(async () => { sessionStorage.clear(); localStorage.clear(); await i18n.changeLanguage('id'); });

describe('akses dan cakupan (UI)', () => {
  it('tanpa login diarahkan ke halaman masuk; tombol produksi nonaktif dengan alasan; mode demo berlabel', async () => {
    window.history.pushState({}, '', '/akreditasi');
    render(<App today={TODAY} />);
    expect(await screen.findByText(/Autentikasi produksi belum dikonfigurasi/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled();
    expect(screen.getAllByText('Data Simulasi').length).toBeGreaterThan(0);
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
    expect(await screen.findByTestId('tpl-csv')).toHaveTextContent('Template CSV: Program studi');
    const guide = () => screen.getByTestId('template-guide');
    expect(within(guide()).getByText('faculty_code')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Jenis dataset'), 'students');
    expect(screen.getByTestId('tpl-csv')).toHaveTextContent('Template CSV: Mahasiswa');
    expect(screen.getByTestId('tpl-xlsx')).toHaveTextContent('Template Excel: Mahasiswa');
    expect(within(guide()).getByText('nim')).toBeInTheDocument();
    expect(within(guide()).queryByText('faculty_code')).not.toBeInTheDocument();

    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:x';
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
    await userEvent.click(screen.getByTestId('tpl-csv'));
    await userEvent.click(screen.getByTestId('tpl-xlsx'));
    expect(names).toEqual(['template_students.csv', 'template_students.xlsx']);
    click.mockRestore();
  });
});
