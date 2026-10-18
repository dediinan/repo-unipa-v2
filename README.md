# Dashboard Akademik UNIPA (MVP)

React + TypeScript (strict) + Tailwind, Recharts, TanStack Table v8, React Hook Form + Zod, SheetJS, i18next (ID/EN).
Backend produksi dirancang di Supabase (PostgreSQL + Auth + RLS + Storage); migrasinya ada di `supabase/migrations`.

## Status jujur: apa yang sudah dan belum

| Area | Status |
|---|---|
| UI, 9 halaman, RBAC, i18n, impor/ekspor, dokumen, audit | **Berjalan** di Mode Demo (data simulasi di memori browser) dan Mode Produksi (Supabase). |
| Skema SQL, RLS, audit append-only, bucket privat, RPC impor transaksional | **Ditulis dan diuji** pada PostgreSQL nyata (PGlite) dengan stub `auth`/`storage`: 11 tes RLS + 8 tes RPC. |
| Adaptor Supabase (login, baca/tulis, impor via RPC, dokumen + signed URL 60 dtk, peran pengguna, audit ekspor) | **Diimplementasikan; diuji dengan klien Supabase palsu** (20 tes). **Belum pernah dijalankan terhadap proyek Supabase sungguhan**: lakukan uji asap (bagian bawah) sebelum dipakai. |
| SSO UNIPA | Belum. Menunggu detail penyedia identitas (OIDC/SAML). Tidak ada tombol SSO palsu. |
| Verifikasi magic-bytes dokumen di server (Edge Function) | Belum; baru di klien. Bucket membatasi MIME & ukuran. |
| Antivirus dokumen | Belum. |
| Agregasi dashboard | Dihitung di klien dari seluruh baris yang boleh dilihat peran (dipaginasi per 1000). Untuk data sangat besar perlu view/RPC agregat. |
| Penguncian optimistis (dua admin menyunting baris sama) | Belum; perubahan terakhir menang (tercatat di audit). |

Mode demo ditandai "Data Simulasi". Seluruh nama prodi/fakultas/nomor SK/tanggal di mode demo fiktif (bukan data resmi UNIPA).

## Menjalankan

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # 73 tes (unit, UI, adaptor klien-palsu, RLS & RPC di PGlite)
npm run build
CHROMIUM_PATH=/path/ke/chromium npm run test:e2e   # 8 skenario E2E (Mode Demo)
```

## Mode Produksi (Supabase)

1. Buat proyek Supabase. Di SQL Editor jalankan **berurutan**: `supabase/migrations/0001_init_schema_rls.sql` lalu `0002_import_rpc.sql` (bucket privat `accreditation-docs` dibuat oleh migrasi).
2. Authentication → Providers → Email: **matikan "Allow new users to sign up"** (akun dibuat admin proyek lewat dasbor: Authentication → Users → Add user).
3. Authentication → URL Configuration: tambahkan `<alamat-aplikasi>/atur-ulang-sandi` ke Redirect URLs (untuk reset kata sandi).
4. Salin `.env.example` → `.env.local`, isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (Project Settings → API; **anon key saja, jangan service-role key**). Restart `npm run dev`.
5. Tetapkan **admin pertama** (akun baru otomatis tanpa peran = tanpa akses apa pun). Jalankan di SQL Editor (berjalan sebagai `postgres`, sehingga pemicu anti-ubah-diri-sendiri tidak menghalangi):

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from public.profiles where email = 'admin@contoh.ac.id'
on conflict (user_id) do update set role = excluded.role;
```
Setelah itu admin menetapkan peran pengguna lain dari halaman Pengguna & Hak Akses.

| Variabel | Fungsi |
|---|---|
| `VITE_SUPABASE_URL` | URL proyek Supabase |
| `VITE_SUPABASE_ANON_KEY` | Anon/public key (aman di klien; keamanan oleh RLS) |

### Deploy di Vercel
`vercel.json` sudah disertakan: semua rute (mis. `/masuk`, `/atur-ulang-sandi`) diarahkan ke `index.html`. Tanpa ini, membuka tautan reset kata sandi atau memuat ulang halaman selain beranda menghasilkan 404. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` di Vercel → Settings → Environment Variables, lalu redeploy (variabel `VITE_*` ditanam saat build).

### Uji asap pada proyek sungguhan (belum dilakukan oleh pengembang)
1. Login admin → data kosong tampil tanpa galat. 2. Impor `templates/faculties.csv` yang diisi, lalu prodi → cek Riwayat Impor dan ulangi file sama (harus "tidak berubah"). 3. Buat akun kaprodi, tetapkan prodi → login: hanya data prodinya; coba buka `/pengguna` (ditolak). 4. Unggah PDF → Buka (signed URL) → URL kedaluwarsa setelah 60 detik. 5. Akun tanpa peran → layar "tanpa akses". 6. Ekspor → muncul di audit.

## Aturan status masa berlaku (Asia/Jayapura, tanggal kalender)

kosong/tidak valid → Data belum lengkap · akhir < hari ini → Kedaluwarsa · 0–180 hari (inklusif) → Segera kedaluwarsa · >180 → Aktif.
Diuji pada 181/180/1/0/−1 hari (`src/lib/accreditation.test.ts`). Status proses perpanjangan disimpan terpisah.

## Template impor
`templates/*.csv` (hanya header). Tanggal: `YYYY-MM-DD` atau `DD/MM/YYYY`. Wizard memberi nomor baris, kolom, dan pesan per kesalahan; baris invalid tidak diimpor diam-diam.

## Struktur
`src/lib` (logika murni: status, importer, exporter, izin, store demo) · `src/pages` · `src/components` · `supabase/migrations` · `tests/sql` · `e2e`.

## Template Impor per Dataset
Di halaman Impor, tombol **Template CSV / Template Excel** otomatis mengikuti dataset yang dipilih
(`template_<dataset>.csv|xlsx`). Berkas Excel berisi sheet `Data` (hanya header) dan sheet `Petunjuk`
(kolom, wajib/opsional, format, contoh fiktif — bukan data resmi). Sheet `Petunjuk` diabaikan saat impor.
Berkas statis juga tersedia di `templates/` (dibuat ulang dengan `npx tsx scripts/gen-templates.ts`).
Excel tidak dapat memaksa validasi dropdown; validasi tetap dilakukan aplikasi saat pratinjau.

## Halaman Masuk dan Mode Demo
Halaman masuk tidak lagi menampilkan mode demo; hanya login Supabase. Kode demo hanya dikompilasi pada build uji
(`VITE_ENABLE_DEMO=true`, dipakai tes otomatis). Hapus variabel itu di Vercel bila ada.

## Tambah Pengguna (Admin)
Menu **Pengguna dan Hak Akses** -> **Tambah pengguna**: surel, nama, kata sandi (diketik 2x, ada tombol tampilkan/sembunyikan),
peran, dan cakupan. Jalankan migrasi berurutan: `0001`, `0002`, `0003_user_invites.sql`, `0004_admin_create_user.sql`.
- Akun dibuat di server lewat fungsi `admin_create_user` (hanya Admin; kunci service-role tidak ada di frontend) dan langsung dapat masuk.
  Kata sandi disimpan sebagai hash bcrypt oleh Supabase Auth, tidak masuk audit log.
- Satu surel hanya boleh terdaftar sekali: surel yang sama pada peran yang sama ditolak; pada peran berbeda diarahkan ke **Ubah peran**.
- Fungsi menulis ke tabel internal `auth.users`/`auth.identities`; diuji pada PostgreSQL lokal (PGlite), belum pada Supabase live.
  Bila login akun buatan gagal, buat akun lewat Supabase -> Authentication -> Users.
- Daftar pengguna menampilkan nama, surel, peran, cakupan, dan status, dengan kotak pencarian.

## Grafik
Halaman **Monitoring Akreditasi** dan **Data Akademik** (tiap tab) menampilkan grafik dari data yang sedang terlihat
(mengikuti cakupan peran dan filter): donat status/jenjang, batang per kategori, batang bertumpuk per fakultas, dan kolom per tahun/angkatan.
Setiap grafik punya tombol **Lihat tabel** (setara teks, tidak hanya warna). Warna status mengikuti makna (hijau/kuning/merah/abu).

## Lembar Kode pada Template Excel
Template Excel **Program Studi** memuat sheet `Kode Fakultas`; template **Mahasiswa**, **Dosen**, dan **Akreditasi** memuat sheet `Kode Prodi`
(kode, nama, fakultas, jenjang). Isinya diambil dari master data saat tombol unduh ditekan, sehingga selalu terbaru; sheet ini dan `Petunjuk`
diabaikan saat impor. Berkas statis di folder `templates/` tidak berisi data master (hanya header) karena dibuat tanpa koneksi data.
