import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

export const id = {
  app: { title: 'Dashboard Akademik UNIPA', demo: 'Data Simulasi', demoNote: 'Mode demo: seluruh data di aplikasi ini fiktif.' },
  nav: { dashboard: 'Dashboard', accreditation: 'Monitoring Akreditasi', academic: 'Data Akademik', import: 'Impor Excel/CSV', documents: 'Dokumen Akreditasi', reports: 'Laporan dan Ekspor', users: 'Pengguna dan Hak Akses', history: 'Riwayat Impor', settings: 'Pengaturan' },
  common: {
    search: 'Cari…', all: 'Semua', loading: 'Memuat…', empty: 'Tidak ada data yang cocok.', error: 'Terjadi kesalahan', retry: 'Coba lagi', cancel: 'Batal', save: 'Simpan', confirm: 'Konfirmasi', close: 'Tutup',
    prev: 'Sebelumnya', next: 'Berikutnya', page: 'Halaman {{page}} dari {{pages}}', rows: '{{count}} baris', add: 'Tambah', edit: 'Ubah', detail: 'Detail', logout: 'Keluar', notifications: 'Notifikasi', noNotifications: 'Tidak ada notifikasi.', language: 'Bahasa', collapse: 'Ciutkan sidebar', expand: 'Bentangkan sidebar', openMenu: 'Buka menu', download: 'Unduh', open: 'Buka', success: 'Berhasil', filters: 'Filter aktif', none: 'Tidak ada', yes: 'Ya', no: 'Tidak', skipToContent: 'Lewati ke konten', required: 'Wajib diisi',
  },
  noPermission: { title: 'Akses ditolak', body: 'Peran Anda tidak memiliki izin untuk membuka halaman ini.', back: 'Kembali ke Dashboard' },
  login: {
    title: 'Masuk', prodTitle: 'Masuk dengan akun universitas', prodDisabled: 'Autentikasi produksi belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY (lihat README). SSO UNIPA menunggu konfigurasi penyedia identitas.',
    email: 'Surel', password: 'Kata sandi', submit: 'Masuk', demoTitle: 'Mode demo (Data Simulasi)', demoBody: 'Pilih peran untuk menjelajah dengan data fiktif. Mode ini tidak terhubung ke data produksi.', enterAs: 'Masuk sebagai {{role}}',
  },
  roles: { admin: 'Admin Akademik / BAAK', pimpinan: 'Pimpinan Universitas', dekan: 'Dekan / Pimpinan Fakultas', kaprodi: 'Ketua Program Studi', dosen: 'Dosen' },
  status: { active: 'Aktif', expiring: 'Segera kedaluwarsa', expired: 'Kedaluwarsa', incomplete: 'Data belum lengkap' },
  renewal: { none: 'Tidak ada proses', preparing: 'Persiapan', submitted: 'Diajukan', visited: 'Visitasi', decided: 'Keputusan terbit' },
  dash: {
    scope: 'Cakupan data: {{scope}}', scopeAll: 'Seluruh universitas', students: 'Mahasiswa aktif', lecturers: 'Dosen', faculties: 'Fakultas', programs: 'Program studi', accStatus: 'Jumlah per status akreditasi', expSoon: 'Berakhir ≤ 180 hari', expired: 'Kedaluwarsa', incomplete: 'Data belum lengkap', lastImport: 'Impor terbaru', noImport: 'Belum ada impor', studentsByFaculty: 'Mahasiswa aktif per fakultas', statusDist: 'Distribusi status akreditasi', timeBuckets: 'Akreditasi menurut rentang waktu menuju tanggal akhir', today: 'Tanggal acuan: {{date}} (Asia/Jayapura)',
    b_expired: 'Kedaluwarsa', b_d0_90: '0–90 hari', b_d91_180: '91–180 hari', b_d181_365: '181–365 hari', b_d365_plus: '> 365 hari', b_incomplete: 'Belum lengkap', dosenNote: 'Sebagai dosen, Anda hanya melihat status akreditasi prodi Anda.',
    warnings: 'Peringatan terdekat',
  },
  acc: {
    program: 'Program studi', faculty: 'Fakultas', agency: 'Lembaga', rank: 'Peringkat', start: 'Mulai', end: 'Berakhir', days: 'Sisa hari', validity: 'Status masa berlaku', renewal: 'Proses perpanjangan', sk: 'Nomor SK', docs: 'Dokumen', docsCount: '{{count}} dokumen', noDocs: 'Belum ada', detail: 'Detail akreditasi', edit: 'Koreksi data', saved: 'Perubahan disimpan dan dicatat di audit log.', daysFmt: '{{count}} hari', daysOver: 'lewat {{count}} hari', noDate: '—', history: 'Riwayat perubahan', onlyAdmin: 'Hanya Admin yang dapat mengoreksi data.', filterProgram: 'Prodi',
  },
  acad: { faculties: 'Fakultas', programs: 'Program studi', students: 'Mahasiswa', lecturers: 'Dosen', code: 'Kode', name: 'Nama', faculty: 'Fakultas', level: 'Jenjang', nim: 'NIM', nidn: 'NIDN/NIP', program: 'Program studi', status: 'Status', year: 'Tahun masuk', saved: 'Data disimpan.', confirmSave: 'Simpan perubahan data ini?', active: 'Aktif', inactive: 'Nonaktif', addTitle: 'Tambah {{what}}', editTitle: 'Ubah {{what}}', readOnly: 'Anda hanya memiliki akses baca.' },
  imp: {
    title: 'Impor Excel/CSV', step1: '1. Jenis dataset', step2: '2. Unggah file', step3: '3. Pilih sheet', step4: '4. Pemetaan kolom', step5: '5. Validasi dan pratinjau', step6: '6. Konfirmasi', dataset: 'Jenis dataset', file: 'File (.xlsx / .csv, maks. 5 MB)', sheet: 'Sheet', mapTarget: 'Kolom tujuan', mapSource: 'Header sumber', notMapped: '— tidak dipetakan —', unmapped: 'Header tidak dikenal/tidak dipakai: {{list}}', validate: 'Validasi dan pratinjau', read: 'Baris dibaca', valid: 'Baris valid', invalid: 'Baris tidak valid', added: 'Data baru', updated: 'Akan diperbarui', unchanged: 'Tidak berubah', conflicts: 'Konflik', warnings: 'Peringatan', errorsTitle: 'Kesalahan dan peringatan', row: 'Baris', column: 'Kolom', message: 'Pesan', commit: 'Jalankan impor', cancel: 'Batalkan impor', cancelled: 'Impor dibatalkan. Tidak ada data yang diubah.', done: 'Impor selesai', doneBody: '{{added}} ditambahkan, {{updated}} diperbarui, {{unchanged}} tidak berubah, {{rejected}} ditolak.', failed: 'Impor gagal. Tidak ada data yang diubah: {{reason}}', viewHistory: 'Lihat riwayat impor', template: 'Unduh template CSV', allInvalid: 'Tidak ada baris valid untuk diimpor.', confirmText: 'Impor {{n}} baris valid ke "{{dataset}}"? {{rejected}} baris tidak valid TIDAK akan diimpor. Perubahan bersifat permanen.', preview: 'Pratinjau (20 baris pertama)', state: 'Status', again: 'Impor lagi', noSheet: 'File tidak memiliki sheet berisi data.', tooMany: 'Jumlah baris melebihi batas {{max}}.',
  },
  docs: { title: 'Dokumen Akreditasi', upload: 'Unggah dokumen', name: 'Nama', type: 'Tipe dokumen', program: 'Program studi', accreditation: 'Akreditasi terkait', uploadedAt: 'Tanggal unggah', uploadedBy: 'Pengunggah', file: 'File', allowed: 'Diizinkan: PDF, DOCX, XLSX, PNG, JPG; maks. 10 MB.', uploaded: 'Dokumen diunggah.', uploadFail: 'Unggah gagal', types: { sk: 'SK Akreditasi', led: 'LED', lkps: 'LKPS', other: 'Lainnya' }, noUpload: 'Anda tidak memiliki izin mengunggah dokumen.', denied: 'Akses ke dokumen ini ditolak.', notStored: 'Berkas tidak tersedia pada sesi ini.', privateNote: 'Mode demo: berkas hanya disimpan di memori browser sesi ini. Produksi memakai bucket privat Supabase dengan signed URL.' },
  rep: { title: 'Laporan dan Ekspor', dataset: 'Dataset laporan', preview: 'Pratinjau jumlah baris: {{count}}', csv: 'Ekspor CSV', xlsx: 'Ekspor XLSX', exported: 'File {{file}} dibuat ({{count}} baris).', fail: 'Ekspor gagal: {{reason}}', noRows: 'Tidak ada baris untuk diekspor.', activeFilters: 'Filter aktif: {{f}}', scopeNote: 'Ekspor hanya memuat data dalam cakupan akses Anda dan tercatat di audit log.' },
  users: { title: 'Pengguna dan Hak Akses', name: 'Nama', email: 'Surel', role: 'Peran', scope: 'Cakupan', account: 'Status akun', change: 'Ubah peran', activate: 'Aktifkan', deactivate: 'Nonaktifkan', confirmRole: 'Ubah peran {{name}} menjadi "{{role}}"? Perubahan dicatat di audit log.', confirmActive: '{{action}} akun {{name}}?', self: 'Anda tidak dapat mengubah peran/akun Anda sendiri.', saved: 'Perubahan hak akses disimpan dan dicatat.', audit: 'Audit log terbaru', accountActive: 'Aktif', accountInactive: 'Nonaktif', scopeFaculty: 'Fakultas', scopeProgram: 'Prodi', scopeUniv: 'Universitas' },
  hist: { title: 'Riwayat Impor', file: 'File', dataset: 'Dataset', by: 'Pengunggah', at: 'Waktu', status: 'Status', ok: 'Berhasil', rejected: 'Ditolak', added: 'Ditambah', updated: 'Diperbarui', detail: 'Detail job', errors: 'Kesalahan per baris', none: 'Belum ada impor.', success: 'Berhasil', failed: 'Gagal', cancelled: 'Dibatalkan', noErrors: 'Tidak ada kesalahan.' },
  set: { title: 'Pengaturan', language: 'Bahasa antarmuka', density: 'Kepadatan tampilan', comfortable: 'Nyaman', compact: 'Ringkas', saved: 'Preferensi disimpan.', sidebar: 'Sidebar awal diciutkan', note: 'Pengaturan administratif dan rahasia tidak tersedia di sini.' },
  validation: { required: 'Wajib diisi', max: 'Terlalu panjang' },
};

export const en: typeof id = {
  app: { title: 'UNIPA Academic Dashboard', demo: 'Simulated Data', demoNote: 'Demo mode: all data in this app is fictitious.' },
  nav: { dashboard: 'Dashboard', accreditation: 'Accreditation Monitoring', academic: 'Academic Data', import: 'Excel/CSV Import', documents: 'Accreditation Documents', reports: 'Reports & Export', users: 'Users & Access', history: 'Import History', settings: 'Settings' },
  common: {
    search: 'Search…', all: 'All', loading: 'Loading…', empty: 'No matching data.', error: 'Something went wrong', retry: 'Try again', cancel: 'Cancel', save: 'Save', confirm: 'Confirm', close: 'Close',
    prev: 'Previous', next: 'Next', page: 'Page {{page}} of {{pages}}', rows: '{{count}} rows', add: 'Add', edit: 'Edit', detail: 'Details', logout: 'Log out', notifications: 'Notifications', noNotifications: 'No notifications.', language: 'Language', collapse: 'Collapse sidebar', expand: 'Expand sidebar', openMenu: 'Open menu', download: 'Download', open: 'Open', success: 'Success', filters: 'Active filters', none: 'None', yes: 'Yes', no: 'No', skipToContent: 'Skip to content', required: 'Required',
  },
  noPermission: { title: 'Access denied', body: 'Your role does not have permission to open this page.', back: 'Back to Dashboard' },
  login: {
    title: 'Sign in', prodTitle: 'Sign in with university account', prodDisabled: 'Production authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see README). UNIPA SSO awaits identity-provider configuration.',
    email: 'Email', password: 'Password', submit: 'Sign in', demoTitle: 'Demo mode (Simulated Data)', demoBody: 'Pick a role to explore with fictitious data. This mode is not connected to production data.', enterAs: 'Enter as {{role}}',
  },
  roles: { admin: 'Academic Admin / BAAK', pimpinan: 'University Leadership', dekan: 'Dean / Faculty Leadership', kaprodi: 'Head of Study Program', dosen: 'Lecturer' },
  status: { active: 'Active', expiring: 'Expiring soon', expired: 'Expired', incomplete: 'Incomplete data' },
  renewal: { none: 'No process', preparing: 'Preparing', submitted: 'Submitted', visited: 'Site visit', decided: 'Decision issued' },
  dash: {
    scope: 'Data scope: {{scope}}', scopeAll: 'Whole university', students: 'Active students', lecturers: 'Lecturers', faculties: 'Faculties', programs: 'Study programs', accStatus: 'Count by accreditation status', expSoon: 'Ending ≤ 180 days', expired: 'Expired', incomplete: 'Incomplete data', lastImport: 'Latest import', noImport: 'No imports yet', studentsByFaculty: 'Active students per faculty', statusDist: 'Accreditation status distribution', timeBuckets: 'Accreditations by time remaining until end date', today: 'Reference date: {{date}} (Asia/Jayapura)',
    b_expired: 'Expired', b_d0_90: '0–90 days', b_d91_180: '91–180 days', b_d181_365: '181–365 days', b_d365_plus: '> 365 days', b_incomplete: 'Incomplete', dosenNote: 'As a lecturer you only see your own program’s accreditation status.',
    warnings: 'Nearest warnings',
  },
  acc: {
    program: 'Study program', faculty: 'Faculty', agency: 'Agency', rank: 'Rank', start: 'Start', end: 'End', days: 'Days left', validity: 'Validity status', renewal: 'Renewal process', sk: 'Decree no.', docs: 'Documents', docsCount: '{{count}} documents', noDocs: 'None yet', detail: 'Accreditation details', edit: 'Correct data', saved: 'Change saved and recorded in the audit log.', daysFmt: '{{count}} days', daysOver: '{{count}} days overdue', noDate: '—', history: 'Change history', onlyAdmin: 'Only Admin can correct data.', filterProgram: 'Program',
  },
  acad: { faculties: 'Faculties', programs: 'Study programs', students: 'Students', lecturers: 'Lecturers', code: 'Code', name: 'Name', faculty: 'Faculty', level: 'Level', nim: 'Student ID', nidn: 'Lecturer ID', program: 'Study program', status: 'Status', year: 'Entry year', saved: 'Data saved.', confirmSave: 'Save these changes?', active: 'Active', inactive: 'Inactive', addTitle: 'Add {{what}}', editTitle: 'Edit {{what}}', readOnly: 'You have read-only access.' },
  imp: {
    title: 'Excel/CSV Import', step1: '1. Dataset type', step2: '2. Upload file', step3: '3. Choose sheet', step4: '4. Column mapping', step5: '5. Validate and preview', step6: '6. Confirm', dataset: 'Dataset type', file: 'File (.xlsx / .csv, max 5 MB)', sheet: 'Sheet', mapTarget: 'Target column', mapSource: 'Source header', notMapped: '— not mapped —', unmapped: 'Unrecognized/unused headers: {{list}}', validate: 'Validate and preview', read: 'Rows read', valid: 'Valid rows', invalid: 'Invalid rows', added: 'New', updated: 'To be updated', unchanged: 'Unchanged', conflicts: 'Conflicts', warnings: 'Warnings', errorsTitle: 'Errors and warnings', row: 'Row', column: 'Column', message: 'Message', commit: 'Run import', cancel: 'Cancel import', cancelled: 'Import cancelled. No data was changed.', done: 'Import finished', doneBody: '{{added}} added, {{updated}} updated, {{unchanged}} unchanged, {{rejected}} rejected.', failed: 'Import failed. No data was changed: {{reason}}', viewHistory: 'View import history', template: 'Download CSV template', allInvalid: 'No valid rows to import.', confirmText: 'Import {{n}} valid rows into "{{dataset}}"? {{rejected}} invalid rows will NOT be imported. This change is permanent.', preview: 'Preview (first 20 rows)', state: 'State', again: 'Import again', noSheet: 'The file has no sheet with data.', tooMany: 'Row count exceeds the limit of {{max}}.',
  },
  docs: { title: 'Accreditation Documents', upload: 'Upload document', name: 'Name', type: 'Document type', program: 'Study program', accreditation: 'Related accreditation', uploadedAt: 'Uploaded', uploadedBy: 'Uploaded by', file: 'File', allowed: 'Allowed: PDF, DOCX, XLSX, PNG, JPG; max 10 MB.', uploaded: 'Document uploaded.', uploadFail: 'Upload failed', types: { sk: 'Accreditation decree', led: 'Self-evaluation (LED)', lkps: 'LKPS', other: 'Other' }, noUpload: 'You are not allowed to upload documents.', denied: 'Access to this document is denied.', notStored: 'File is not available in this session.', privateNote: 'Demo mode: files are kept only in this browser session’s memory. Production uses a private Supabase bucket with signed URLs.' },
  rep: { title: 'Reports & Export', dataset: 'Report dataset', preview: 'Row count preview: {{count}}', csv: 'Export CSV', xlsx: 'Export XLSX', exported: 'File {{file}} created ({{count}} rows).', fail: 'Export failed: {{reason}}', noRows: 'No rows to export.', activeFilters: 'Active filters: {{f}}', scopeNote: 'Exports only contain data within your access scope and are recorded in the audit log.' },
  users: { title: 'Users & Access', name: 'Name', email: 'Email', role: 'Role', scope: 'Scope', account: 'Account status', change: 'Change role', activate: 'Activate', deactivate: 'Deactivate', confirmRole: 'Change {{name}}’s role to "{{role}}"? The change is recorded in the audit log.', confirmActive: '{{action}} account {{name}}?', self: 'You cannot change your own role/account.', saved: 'Access change saved and recorded.', audit: 'Latest audit log', accountActive: 'Active', accountInactive: 'Inactive', scopeFaculty: 'Faculty', scopeProgram: 'Program', scopeUniv: 'University' },
  hist: { title: 'Import History', file: 'File', dataset: 'Dataset', by: 'Uploaded by', at: 'Time', status: 'Status', ok: 'Succeeded', rejected: 'Rejected', added: 'Added', updated: 'Updated', detail: 'Job details', errors: 'Row errors', none: 'No imports yet.', success: 'Success', failed: 'Failed', cancelled: 'Cancelled', noErrors: 'No errors.' },
  set: { title: 'Settings', language: 'Interface language', density: 'Display density', comfortable: 'Comfortable', compact: 'Compact', saved: 'Preference saved.', sidebar: 'Start with sidebar collapsed', note: 'Administrative and secret settings are not available here.' },
  validation: { required: 'Required', max: 'Too long' },
};

export function readLang(): 'id' | 'en' {
  try { const v = localStorage.getItem('unipa.lang'); if (v === 'en' || v === 'id') return v; } catch { /* ignore */ }
  return 'id';
}

void i18n.use(initReactI18next).init({
  resources: { id: { translation: id }, en: { translation: en } },
  lng: readLang(),
  fallbackLng: 'id',
  interpolation: { escapeValue: false },
});

export function setLang(lng: 'id' | 'en') {
  void i18n.changeLanguage(lng);
  document.documentElement.lang = lng;
  try { localStorage.setItem('unipa.lang', lng); } catch { /* ignore */ }
}

export default i18n;
