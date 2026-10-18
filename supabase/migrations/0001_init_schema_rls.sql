-- Dashboard Akademik UNIPA — skema awal, RLS, audit, dan Storage privat.
-- Tidak ada data seed. Tidak ada kebijakan "izinkan semua". Gagal-tertutup: pengguna tanpa baris user_roles tidak melihat apa pun.

-- ===== Tipe =====
create type app_role as enum ('admin', 'pimpinan', 'dekan', 'kaprodi', 'dosen');
create type renewal_status as enum ('none', 'preparing', 'submitted', 'visited', 'decided');
create type import_status as enum ('success', 'failed', 'cancelled');

-- ===== Tabel =====
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table faculties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table programs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(name) <= 200),
  faculty_id uuid not null references faculties (id) on delete restrict,
  level text not null default 'S1',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index programs_faculty_idx on programs (faculty_id);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles (id) on delete cascade,
  role app_role not null,
  faculty_id uuid references faculties (id) on delete restrict,
  program_id uuid references programs (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- cakupan wajib sesuai peran (gagal-tertutup)
  constraint scope_matches_role check (
    role in ('admin', 'pimpinan')
    or (role = 'dekan' and faculty_id is not null)
    or (role in ('kaprodi', 'dosen') and program_id is not null)
  )
);

create table students (
  id uuid primary key default gen_random_uuid(),
  nim text not null unique,
  full_name text not null,
  program_id uuid not null references programs (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'inactive')),
  entry_year int check (entry_year between 1900 and 2100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_program_idx on students (program_id);

create table lecturers (
  id uuid primary key default gen_random_uuid(),
  nidn text not null unique,
  full_name text not null,
  program_id uuid not null references programs (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lecturers_program_idx on lecturers (program_id);

create table accreditations (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs (id) on delete restrict,
  agency text not null,
  rank text not null,
  start_date date,
  end_date date,
  sk_number text not null default '',
  renewal_status renewal_status not null default 'none', -- terpisah dari status masa berlaku (dihitung di aplikasi)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_date is null or end_date is null or end_date >= start_date)
);
-- kunci alami idempoten untuk impor (start_date NULL diperlakukan sama)
create unique index accreditations_natural_key on accreditations (program_id, agency, rank, coalesce(start_date, date '0001-01-01'));
create index accreditations_end_date_idx on accreditations (end_date);
create index accreditations_program_idx on accreditations (program_id);

create table documents (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs (id) on delete restrict,
  accreditation_id uuid references accreditations (id) on delete set null,
  name text not null check (char_length(name) <= 150),
  doc_type text not null check (doc_type in ('sk', 'led', 'lkps', 'other')),
  storage_path text not null unique, -- '<program_id>/<uuid>-<nama aman>'
  mime text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid not null references profiles (id),
  created_at timestamptz not null default now(),
  check (storage_path like program_id::text || '/%')
);
create index documents_program_idx on documents (program_id);

create table import_jobs (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique, -- dipakai ulang saat retry agar tidak menggandakan job
  dataset text not null check (dataset in ('faculties', 'programs', 'students', 'lecturers', 'accreditations')),
  file_name text not null,
  uploaded_by uuid not null references profiles (id),
  status import_status not null,
  rows_read int not null default 0,
  rows_ok int not null default 0,
  rows_rejected int not null default 0,
  rows_added int not null default 0,
  rows_updated int not null default 0,
  rows_unchanged int not null default 0,
  failure_reason text,
  created_at timestamptz not null default now()
);

create table import_errors (
  id bigint generated always as identity primary key,
  job_id uuid not null references import_jobs (id) on delete cascade,
  row_number int not null,
  column_name text not null,
  message text not null,
  severity text not null default 'error' check (severity in ('error', 'warning'))
);
create index import_errors_job_idx on import_errors (job_id);

create table audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}'::jsonb
);
create index audit_logs_at_idx on audit_logs (at desc);

create table app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references profiles (id),
  updated_at timestamptz not null default now()
);

-- ===== Fungsi bantu (SECURITY DEFINER: membaca user_roles tanpa rekursi RLS) =====
create function current_app_role() returns app_role
language sql stable security definer set search_path = public as $$
  select ur.role from user_roles ur join profiles p on p.id = ur.user_id
  where ur.user_id = auth.uid() and p.active
$$;

create function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_app_role() = 'admin', false)
$$;

create function program_in_scope(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case ur.role
      when 'admin' then true
      when 'pimpinan' then true
      when 'dekan' then exists (select 1 from programs pr where pr.id = pid and pr.faculty_id = ur.faculty_id)
      else ur.program_id = pid
    end
    from user_roles ur join profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and p.active
  ), false)
$$;

create function faculty_in_scope(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case ur.role
      when 'admin' then true
      when 'pimpinan' then true
      when 'dekan' then ur.faculty_id = fid
      else exists (select 1 from programs pr where pr.id = ur.program_id and pr.faculty_id = fid)
    end
    from user_roles ur join profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and p.active
  ), false)
$$;

-- ===== Audit (tidak dapat dimanipulasi pengguna biasa) =====
create function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
  rid text;
begin
  if tg_op = 'DELETE' then rec := to_jsonb(old); else rec := to_jsonb(new); end if;
  rid := rec ->> 'id';
  insert into audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), lower(tg_op), tg_table_name, rid,
          case tg_op
            when 'INSERT' then jsonb_build_object('new', to_jsonb(new))
            when 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
            else jsonb_build_object('old', to_jsonb(old))
          end);
  return coalesce(new, old);
end $$;

create function audit_logs_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs bersifat append-only';
end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function audit_logs_immutable();

-- Pencatatan ekspor sensitif (dipanggil aplikasi lewat RPC; dosen tidak boleh)
create function log_export(p_dataset text, p_detail jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if current_app_role() is null or current_app_role() = 'dosen' then
    raise exception 'tidak berwenang';
  end if;
  insert into audit_logs (actor_id, action, entity, detail) values (auth.uid(), 'export', p_dataset, coalesce(p_detail, '{}'::jsonb));
end $$;

-- Pengguna tidak boleh mengubah peran/akunnya sendiri (cegah eskalasi); tiap perubahan tercatat
create function block_self_role_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); target uuid;
begin
  if tg_op = 'DELETE' then target := old.user_id; else target := new.user_id; end if;
  if uid is not null and target = uid then
    raise exception 'tidak boleh mengubah peran sendiri';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create function block_self_account_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.id = auth.uid() and new.active is distinct from old.active then
    raise exception 'tidak boleh mengubah status akun sendiri';
  end if;
  return new;
end $$;
create trigger user_roles_no_self before insert or update or delete on user_roles for each row execute function block_self_role_change();
create trigger profiles_no_self before update on profiles for each row execute function block_self_account_change();

create trigger audit_user_roles after insert or update or delete on user_roles for each row execute function audit_row();
create trigger audit_profiles after update or delete on profiles for each row execute function audit_row();
create trigger audit_accreditations after insert or update or delete on accreditations for each row execute function audit_row();
create trigger audit_faculties after insert or update or delete on faculties for each row execute function audit_row();
create trigger audit_programs after insert or update or delete on programs for each row execute function audit_row();
create trigger audit_documents after insert or delete on documents for each row execute function audit_row();

-- Akun baru TIDAK mendapat peran apa pun (gagal-tertutup) sampai Admin menetapkannya
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name) values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- updated_at
create function touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger t_faculties before update on faculties for each row execute function touch_updated_at();
create trigger t_programs before update on programs for each row execute function touch_updated_at();
create trigger t_students before update on students for each row execute function touch_updated_at();
create trigger t_lecturers before update on lecturers for each row execute function touch_updated_at();
create trigger t_accreditations before update on accreditations for each row execute function touch_updated_at();
create trigger t_user_roles before update on user_roles for each row execute function touch_updated_at();
create trigger t_profiles before update on profiles for each row execute function touch_updated_at();

-- ===== Hak dasar tabel =====
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on audit_logs from authenticated;

-- ===== RLS =====
alter table profiles enable row level security;
alter table user_roles enable row level security;
alter table faculties enable row level security;
alter table programs enable row level security;
alter table students enable row level security;
alter table lecturers enable row level security;
alter table accreditations enable row level security;
alter table documents enable row level security;
alter table import_jobs enable row level security;
alter table import_errors enable row level security;
alter table audit_logs enable row level security;
alter table app_settings enable row level security;

-- profiles: baca diri sendiri atau (admin) semua; ubah hanya admin
create policy profiles_select on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy profiles_update on profiles for update to authenticated using (is_admin()) with check (is_admin());

-- user_roles: baca baris sendiri atau admin; tulis hanya admin (self-change diblokir trigger)
create policy user_roles_select on user_roles for select to authenticated using (user_id = auth.uid() or is_admin());
create policy user_roles_write on user_roles for all to authenticated using (is_admin()) with check (is_admin());

-- data referensi akademik
create policy faculties_select on faculties for select to authenticated using (faculty_in_scope(id));
create policy faculties_write on faculties for all to authenticated using (is_admin()) with check (is_admin());
create policy programs_select on programs for select to authenticated using (program_in_scope(id));
create policy programs_write on programs for all to authenticated using (is_admin()) with check (is_admin());

-- mahasiswa & dosen: dosen TIDAK mendapat akses baca (hanya yang eksplisit diizinkan)
create policy students_select on students for select to authenticated
  using (current_app_role() in ('admin', 'pimpinan', 'dekan', 'kaprodi') and program_in_scope(program_id));
create policy students_write on students for all to authenticated using (is_admin()) with check (is_admin());
create policy lecturers_select on lecturers for select to authenticated
  using (current_app_role() in ('admin', 'pimpinan', 'dekan', 'kaprodi') and program_in_scope(program_id));
create policy lecturers_write on lecturers for all to authenticated using (is_admin()) with check (is_admin());

-- akreditasi: semua peran melihat cakupannya (dosen: prodi sendiri); koreksi hanya admin
create policy accreditations_select on accreditations for select to authenticated using (program_in_scope(program_id));
create policy accreditations_write on accreditations for all to authenticated using (is_admin()) with check (is_admin());

-- dokumen
create policy documents_select on documents for select to authenticated
  using (current_app_role() in ('admin', 'pimpinan', 'dekan', 'kaprodi') and program_in_scope(program_id));
create policy documents_insert on documents for insert to authenticated
  with check (current_app_role() in ('admin', 'kaprodi') and program_in_scope(program_id) and uploaded_by = auth.uid());
create policy documents_update on documents for update to authenticated using (is_admin()) with check (is_admin());
create policy documents_delete on documents for delete to authenticated using (is_admin());

-- impor: hanya admin
create policy import_jobs_select on import_jobs for select to authenticated using (is_admin());
create policy import_jobs_insert on import_jobs for insert to authenticated with check (is_admin() and uploaded_by = auth.uid());
create policy import_jobs_update on import_jobs for update to authenticated using (is_admin()) with check (is_admin());
create policy import_errors_select on import_errors for select to authenticated using (is_admin());
create policy import_errors_insert on import_errors for insert to authenticated with check (is_admin());

-- audit: hanya admin membaca; tidak ada kebijakan tulis (hanya fungsi SECURITY DEFINER)
create policy audit_logs_select on audit_logs for select to authenticated using (is_admin());

-- pengaturan aplikasi
create policy app_settings_select on app_settings for select to authenticated using (current_app_role() is not null);
create policy app_settings_write on app_settings for all to authenticated using (is_admin()) with check (is_admin());

-- ===== Storage: bucket privat =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('accreditation-docs', 'accreditation-docs', false, 10485760,
  array['application/pdf', 'image/png', 'image/jpeg',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy docs_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'accreditation-docs' and exists (
    select 1 from public.documents d
    where d.storage_path = storage.objects.name
      and public.current_app_role() in ('admin', 'pimpinan', 'dekan', 'kaprodi')
      and public.program_in_scope(d.program_id)));
create policy docs_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'accreditation-docs'
    and public.current_app_role() in ('admin', 'kaprodi')
    and public.program_in_scope(((storage.foldername(name))[1])::uuid));
create policy docs_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'accreditation-docs' and public.is_admin());
