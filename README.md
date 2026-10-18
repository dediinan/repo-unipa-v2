# Dashboard Akademik UNIPA (MVP)

React + TypeScript (strict) + Tailwind, Recharts, TanStack Table v8, React Hook Form + Zod, SheetJS, i18next (ID/EN).
Backend produksi dirancang di Supabase (PostgreSQL + Auth + RLS + Storage); migrasinya ada di `supabase/migrations`.

## Status jujur: apa yang sudah dan belum

| Area | Status |
|---|---|
| UI, 9 halaman, RBAC di UI, i18n, impor/ekspor, dokumen, audit | **Berjalan dalam Mode Demo** (data simulasi di memori browser; hilang saat reload) |
| Skema SQL, RLS, audit append-only, bucket privat | **Ditulis dan diuji** pada PostgreSQL nyata (PGlite) dengan stub `auth`/`storage` — 11 tes RLS. **Belum dijalankan pada proyek Supabase sungguhan.** |
| Login produksi (Supabase Auth) | **Belum diimplementasikan.** Form dinonaktifkan dengan penjelasan. Tidak ada tombol SSO palsu. |
| Adaptor data Supabase (repositori yang membaca/menulis tabel, signed URL, RPC impor transaksional) | **Belum diimplementasikan.** UI saat ini memakai store demo. |
| SSO UNIPA | Menunggu detail penyedia identitas (OIDC/SAML). |
| Verifikasi magic-bytes dokumen di server (Edge Function) | Baru di klien; bucket membatasi MIME & ukuran. |
| Pemindaian antivirus dokumen | Belum. |

Mode demo ditandai "Data Simulasi" di topbar, login, dan dashboard. Seluruh nama prodi/fakultas/nomor SK/tanggal di mode demo fiktif (bukan data resmi UNIPA).

## Menjalankan

```bash
npm install
npm run dev          # http://localhost:5173 → pilih peran pada "Mode demo"
npm test             # 45 tes unit/integrasi (termasuk RLS di PGlite)
npm run build
CHROMIUM_PATH=/path/ke/chromium npm run test:e2e   # 8 skenario E2E (Playwright)
```

## Konfigurasi Supabase (untuk tahap berikutnya)

1. Buat proyek Supabase; jalankan `supabase/migrations/0001_init_schema_rls.sql` (SQL editor atau `supabase db push`).
2. Salin `.env.example` → `.env.local`, isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (anon key saja).
3. **Jangan** menaruh service-role key di frontend. Pembuatan pengguna & penetapan peran pertama dilakukan lewat SQL/dasbor Supabase oleh pemilik proyek (akun baru otomatis tanpa peran = tanpa akses).
4. Variabel lingkungan: lihat tabel di bawah.

| Variabel | Fungsi |
|---|---|
| `VITE_SUPABASE_URL` | URL proyek Supabase |
| `VITE_SUPABASE_ANON_KEY` | Anon/public key (aman di klien; keamanan oleh RLS) |

## Aturan status masa berlaku (Asia/Jayapura, tanggal kalender)

kosong/tidak valid → Data belum lengkap · akhir < hari ini → Kedaluwarsa · 0–180 hari (inklusif) → Segera kedaluwarsa · >180 → Aktif.
Diuji pada 181/180/1/0/−1 hari (`src/lib/accreditation.test.ts`). Status proses perpanjangan disimpan terpisah.

## Template impor
`templates/*.csv` (hanya header). Tanggal: `YYYY-MM-DD` atau `DD/MM/YYYY`. Wizard memberi nomor baris, kolom, dan pesan per kesalahan; baris invalid tidak diimpor diam-diam.

## Struktur
`src/lib` (logika murni: status, importer, exporter, izin, store demo) · `src/pages` · `src/components` · `supabase/migrations` · `tests/sql` · `e2e`.
