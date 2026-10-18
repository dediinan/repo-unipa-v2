-- 0001_schema.sql — Skema awal Dashboard Akademik UNIPA
-- Jalankan berurutan: 0001 (skema) -> 0002 (RLS) -> 0003 (storage + RPC).
-- Catatan: dokumen ini BELUM diuji pada instans Supabase nyata. Lihat README bagian "Status pengujian".

-- ---------- Tipe enumerasi ----------
create type public.app_role as enum ('admin', 'pimpinan', 'dekan', 'kaprodi', 'dosen');
create type public.account_status as enum ('pending', 'active', 'suspended');
create type public.renewal_status as enum ('none', 'preparing', 'submitted', 'in_assessment', 'completed');
create type public.import_dataset as enum ('faculties', 'programs', 'students', 'lecturers', 'accreditations');
create type public.import_status as enum ('processing', 'completed', 'failed');

-- ---------- Fungsi umum ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- Struktur akademik ----------
create table public.faculties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(btrim(code)) between 1 and 40),
  name text not null check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(btrim(code)) between 1 and 40),
  name text not null check (length(btrim(name)) between 1 and 200),
  faculty_id uuid not null references public.faculties(id) on delete restrict,
  level text check (level is null or length(level) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index programs_faculty_idx on public.programs(faculty_id);

-- Pengguna: profil ditautkan ke auth.users. Peran disimpan terpisah (user_roles) agar tidak dapat diubah via profil.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  account_status public.account_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role public.app_role not null,
  faculty_id uuid references public.faculties(id) on delete restrict,
  program_id uuid references public.programs(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- cakupan wajib sesuai peran
  constraint user_roles_scope_chk check (
    (role in ('admin', 'pimpinan') and faculty_id is null and program_id is null)
    or (role = 'dekan' and faculty_id is not null and program_id is null)
    or (role in ('kaprodi', 'dosen') and program_id is not null and faculty_id is null)
  )
);
create index user_roles_faculty_idx on public.user_roles(faculty_id);
create index user_roles_program_idx on public.user_roles(program_id);

-- Data mahasiswa sengaja minimal: tanpa nama / kontak (prinsip minimisasi data pribadi).
create table public.students (
  id uuid primary key default gen_random_uuid(),
  nim text not null unique check (length(btrim(nim)) between 3 and 30),
  program_id uuid not null references public.programs(id) on delete restrict,
  entry_year integer not null check (entry_year between 1950 and 2100),
  status text not null check (status in ('active', 'leave', 'graduated', 'dropout')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_program_idx on public.students(program_id);
create index students_status_idx on public.students(status);

create table public.lecturers (
  id uuid primary key default gen_random_uuid(),
  nidn text not null unique check (length(btrim(nidn)) between 3 and 30),
  full_name text not null check (length(btrim(full_name)) between 1 and 200),
  program_id uuid not null references public.programs(id) on delete restrict,
  status text not null check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lecturers_program_idx on public.lecturers(program_id);

-- ---------- Akreditasi ----------
-- Status masa berlaku (aktif / segera kedaluwarsa / kedaluwarsa / belum lengkap) TIDAK disimpan:
-- selalu dihitung dari end_date terhadap tanggal kalender Asia/Jayapura. Yang disimpan hanya status proses perpanjangan.
create table public.accreditations (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete restrict,
  agency text not null check (length(btrim(agency)) between 1 and 200),
  rank text not null check (length(btrim(rank)) between 1 and 100),
  start_date date,
  end_date date,
  sk_number text not null check (length(btrim(sk_number)) between 1 and 200),
  renewal_status public.renewal_status not null default 'none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accreditations_dates_chk check (start_date is null or end_date is null or end_date >= start_date),
  constraint accreditations_natural_key unique (program_id, agency, sk_number)
);
create index accreditations_program_idx on public.accreditations(program_id);
create index accreditations_end_date_idx on public.accreditations(end_date);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete restrict,
  accreditation_id uuid references public.accreditations(id) on delete set null,
  name text not null check (length(btrim(name)) between 1 and 255),
  doc_type text not null check (doc_type in ('sk', 'led', 'lkps', 'evidence', 'other')),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  uploaded_at timestamptz not null default now()
);
create index documents_program_idx on public.documents(program_id);
create index documents_accreditation_idx on public.documents(accreditation_id);

-- ---------- Impor ----------
create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  dataset public.import_dataset not null,
  file_name text not null,
  file_sha256 text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  status public.import_status not null default 'processing',
  rows_read integer not null default 0,
  rows_valid integer not null default 0,
  rows_rejected integer not null default 0,
  rows_inserted integer not null default 0,
  rows_updated integer not null default 0,
  error_message text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index import_jobs_created_by_idx on public.import_jobs(created_by);
create index import_jobs_created_at_idx on public.import_jobs(created_at desc);

create table public.import_errors (
  id uuid primary key default gen_random_uuid(),
  import_job_id uuid not null references public.import_jobs(id) on delete cascade,
  row_number integer not null,
  column_name text,
  message text not null,
  severity text not null default 'error' check (severity in ('error', 'conflict', 'warning'))
);
create index import_errors_job_idx on public.import_errors(import_job_id);

-- ---------- Audit & pengaturan ----------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
create index audit_logs_created_at_idx on public.audit_logs(created_at desc);

-- Audit log bersifat append-only: UPDATE / DELETE ditolak untuk semua peran (termasuk admin aplikasi).
create or replace function public.block_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'audit_logs bersifat append-only';
end;
$$;
create trigger audit_logs_no_update before update or delete on public.audit_logs
  for each row execute function public.block_audit_mutation();

-- Pengaturan aplikasi NON-rahasia. Jangan simpan kunci / token di tabel ini.
create table public.app_settings (
  key text primary key check (key !~* '(secret|password|token|service[_-]?role)'),
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------- Trigger updated_at ----------
do $$
declare t text;
begin
  foreach t in array array['faculties','programs','profiles','user_roles','students','lecturers','accreditations'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
  end loop;
end $$;

-- ---------- Trigger audit perubahan sumber ----------
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_id text;
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end;
begin
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, v_id, jsonb_build_object('old', v_old, 'new', v_new));
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['faculties','programs','students','lecturers','accreditations','user_roles','documents'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()', t || '_audit', t);
  end loop;
end $$;

-- Profil baru otomatis dibuat saat pengguna mendaftar; status awal "pending" (tanpa akses) sampai admin mengaktifkan.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
