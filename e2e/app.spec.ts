import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fx = (n: string) => `e2e/fixtures/${n}`;
const DEMO_IDS: [RegExp, string][] = [[/Dosen/, 'u-dosen'], [/Dekan/, 'u-dekan'], [/Ketua/, 'u-kaprodi'], [/Admin/, 'u-admin']];
// Mode demo hanya ada pada build uji dan tidak punya tombol di halaman masuk: sesi uji disemai lewat sessionStorage.
async function login(page: Page, role: RegExp) {
  const id = DEMO_IDS.find(([re]) => re.source === role.source)?.[1] ?? 'u-admin';
  await page.goto('/masuk');
  await expect(page.getByRole('button', { name: 'Masuk' })).toBeVisible();
  await page.evaluate((u) => { sessionStorage.setItem('unipa.mode', 'demo'); sessionStorage.setItem('unipa.demoUser', u); }, id);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
}
const nav = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Navigasi utama' }).first().getByRole('link', { name }).click();
async function startImport(page: Page, file: string) {
  await nav(page, /Impor Excel/);
  await page.getByLabel('Jenis dataset').selectOption('programs');
  await page.getByLabel(/File \(/).setInputFiles(fx(file));
  await page.getByRole('button', { name: 'Validasi dan pratinjau' }).click();
  await expect(page.getByTestId('import-preview')).toBeVisible();
}

test('admin: impor valid -> pratinjau -> konfirmasi -> KPI dan riwayat diperbarui; retry idempoten', async ({ page }) => {
  await login(page, /Admin Akademik/);
  await expect(page.getByTestId('kpi-programs')).toContainText('8');
  await startImport(page, 'programs_valid.csv');
  await expect(page.getByTestId('sum-read')).toHaveText('2');
  await expect(page.getByTestId('sum-added')).toHaveText('1');
  await expect(page.getByTestId('sum-updated')).toHaveText('1');
  await page.getByRole('button', { name: 'Jalankan impor' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Jalankan impor' }).click();
  await expect(page.getByTestId('import-result')).toContainText('1 ditambahkan, 1 diperbarui');
  await nav(page, /Dashboard/);
  await expect(page.getByTestId('kpi-programs')).toContainText('9');
  // retry file yang sama: tidak menggandakan
  await startImport(page, 'programs_valid.csv');
  await expect(page.getByTestId('sum-added')).toHaveText('0');
  await expect(page.getByTestId('sum-unchanged')).toHaveText('2');
  await page.getByRole('button', { name: 'Jalankan impor' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Jalankan impor' }).click();
  await nav(page, /Dashboard/);
  await expect(page.getByTestId('kpi-programs')).toContainText('9');
  await nav(page, /Riwayat Impor/);
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(3); // header + 2 job
});

test('admin: file invalid -> kesalahan per baris/kolom; tombol impor nonaktif; batal tidak mengubah data', async ({ page }) => {
  await login(page, /Admin Akademik/);
  await startImport(page, 'programs_invalid.csv');
  await expect(page.getByTestId('sum-valid')).toHaveText('0');
  await expect(page.getByTestId('sum-invalid')).toHaveText('3');
  const err = page.getByTestId('import-preview').getByRole('row', { name: /TIDAK-ADA" tidak ditemukan/ }).first();
  await expect(err).toContainText('2'); await expect(err).toContainText('faculty_code');
  await expect(page.getByRole('button', { name: 'Jalankan impor' })).toBeDisabled();
  await page.getByRole('button', { name: 'Batalkan impor' }).first().click();
  await expect(page.getByText('Impor dibatalkan. Tidak ada data yang diubah.')).toBeVisible();
  await nav(page, /Dashboard/);
  await expect(page.getByTestId('kpi-programs')).toContainText('8');
});

test('admin: baris invalid tidak diimpor diam-diam (campuran valid+invalid) dan batal sebelum commit', async ({ page }) => {
  await login(page, /Admin Akademik/);
  await startImport(page, 'programs_mixed.csv');
  await expect(page.getByTestId('sum-valid')).toHaveText('1'); await expect(page.getByTestId('sum-invalid')).toHaveText('1');
  await page.getByRole('button', { name: 'Jalankan impor' }).click();
  await expect(page.getByRole('dialog')).toContainText('1 baris tidak valid TIDAK akan diimpor');
  await page.getByRole('dialog').getByRole('button', { name: 'Batal' }).click();
  await nav(page, /Dashboard/);
  await expect(page.getByTestId('kpi-programs')).toContainText('8');
});

test('dekan: tidak ada menu impor/pengguna, URL langsung ditolak, data hanya fakultasnya', async ({ page }) => {
  await login(page, /Dekan/);
  await expect(page.getByRole('navigation', { name: 'Navigasi utama' }).first().getByRole('link', { name: /Impor Excel/ })).toHaveCount(0);
  await expect(page.getByTestId('kpi-programs')).toContainText('3');
  await page.goto('/impor');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await page.goto('/pengguna');
  await expect(page.getByTestId('no-permission')).toBeVisible();
});

test('ekspor menghormati filter & cakupan (dekan: hanya fakultasnya) dan menghasilkan file nyata', async ({ page }) => {
  await login(page, /Dekan/);
  await nav(page, /Laporan dan Ekspor/);
  await expect(page.getByTestId('row-preview')).toContainText('3'); // 3 akreditasi fakultas A
  await page.getByLabel('Status masa berlaku').selectOption('expiring');
  const n = Number((await page.getByTestId('row-preview').innerText()).match(/\d+/)![0]);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Ekspor CSV' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^unipa_accreditations_\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = readFileSync(await dl.path()!, 'utf8').replace(/^﻿/, '').trim().split(/\r\n/);
  expect(lines.length - 1).toBe(n);
  expect(lines.join('\n')).not.toContain('Fakultas Simulasi B');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Ekspor XLSX' }).click()]);
  expect(dl2.suggestedFilename()).toMatch(/\.xlsx$/);
});

test('dokumen: kaprodi mengunggah PDF sah; file palsu (isi bukan PDF) ditolak; dosen tidak dapat mengunggah', async ({ page }) => {
  await login(page, /Ketua Program Studi/);
  await nav(page, /Dokumen Akreditasi/);
  await page.getByRole('button', { name: 'Unggah dokumen' }).click();
  await page.getByLabel(/Program studi \*/).selectOption({ label: 'Prodi Simulasi A1' });
  await page.getByLabel(/^File \*/).setInputFiles(fx('fake.pdf'));
  await page.getByRole('dialog').getByRole('button', { name: 'Unggah dokumen' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Isi file tidak sesuai');
  await page.getByLabel(/^File \*/).setInputFiles(fx('ok.pdf'));
  await page.getByRole('dialog').getByRole('button', { name: 'Unggah dokumen' }).click();
  await expect(page.getByText('Dokumen diunggah.')).toBeVisible();
  await expect(page.getByRole('table')).toContainText('ok.pdf');
  await page.getByRole('button', { name: 'Keluar' }).click();
  await login(page, /Dosen/);
  await page.goto('/dokumen');
  await expect(page.getByTestId('no-permission')).toBeVisible();
});

test('mobile 360px: tanpa gulir horizontal halaman, drawer navigasi berfungsi', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await login(page, /Admin Akademik/);
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await noOverflow();
  await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: /Monitoring Akreditasi/ }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await noOverflow();
  await page.getByRole('button', { name: 'Buka menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: /Impor Excel/ }).click();
  await noOverflow();
});

test('bahasa: pengalih mengubah UI dan bertahan', async ({ page }) => {
  await login(page, /Admin Akademik/);
  await page.getByLabel('Bahasa').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  await expect(page.getByText('Active students', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Active students', { exact: true })).toBeVisible();
});
