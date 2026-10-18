-- 0002_rls.sql — Row Level Security
-- Prinsip: default tolak. Tidak ada kebijakan "using (true)". Peran & cakupan SELALU dibaca dari tabel
-- user_roles berdasarkan auth.uid(); identitas fakultas/prodi dari browser tidak pernah dipercaya.

-- ---------- Fungsi bantu (security definer agar tidak rekursif terhadap RLS) ----------
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  );
$$;

create or replace function public.app_role_of_user()
returns public.app_role language sql stable security definer set search_path = public as $$
  select ur.role
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = auth.uid() and p.account_status = 'active';
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role_of_user() = 'admin', false);
$$;

create or replace function public.can_access_faculty(p_faculty uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.app_role_of_user()
    when 'admin' then true
    when 'pimpinan' then true
    when 'dekan' then exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.faculty_id = p_faculty)
    when 'kaprodi' then exists (
      select 1 from public.user_roles ur join public.programs pr on pr.id = ur.program_id
      where ur.user_id = auth.uid() and pr.faculty_id = p_faculty)
    when 'dosen' then exists (
      select 1 from public.user_roles ur join public.programs pr on pr.id = ur.program_id
      where ur.user_id = auth.uid() and pr.faculty_id = p_faculty)
    else false
  end;
$$;

create or replace function public.can_access_program(p_program uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.app_role_of_user()
    when 'admin' then true
    when 'pimpinan' then true
    when 'dekan' then exists (
      select 1 from public.user_roles ur join public.programs pr on pr.faculty_id = ur.faculty_id
      where ur.user_id = auth.uid() and pr.id = p_program)
    when 'kaprodi' then exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.program_id = p_program)
    when 'dosen' then exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.program_id = p_program)
    else false
  end;
$$;

-- Peran yang boleh melihat data mahasiswa/dosen/dokumen (dosen tidak).
create or replace function public.can_view_people_and_docs()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role_of_user() in ('admin', 'pimpinan', 'dekan', 'kaprodi'), false);
$$;

-- ---------- Hak akses tabel: cabut semua dari anon; berikan minimum ke authenticated ----------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
revoke all on all functions in schema public from anon;

grant select, insert, update, delete on public.faculties, public.programs, public.students, public.lecturers,
  public.accreditations, public.documents, public.user_roles, public.app_settings to authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.import_jobs, public.import_errors, public.audit_logs to authenticated;
-- import_jobs / import_errors / audit_logs hanya ditulis lewat fungsi security definer (0003) dan trigger.

-- ---------- Aktifkan RLS ----------
alter table public.faculties enable row level security;
alter table public.programs enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.students enable row level security;
alter table public.lecturers enable row level security;
alter table public.accreditations enable row level security;
alter table public.documents enable row level security;
alter table public.import_jobs enable row level security;
alter table public.import_errors enable row level security;
alter table public.audit_logs enable row level security;
alter table public.app_settings enable row level security;
alter table public.faculties force row level security;
alter table public.programs force row level security;
alter table public.user_roles force row level security;
alter table public.audit_logs force row level security;

-- ---------- faculties ----------
create policy faculties_select on public.faculties for select to authenticated
  using (public.can_access_faculty(id));
create policy faculties_admin_write on public.faculties for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- programs ----------
create policy programs_select on public.programs for select to authenticated
  using (public.can_access_program(id));
create policy programs_admin_write on public.programs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- profiles ----------
create policy profiles_select_self_or_admin on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
-- Hanya admin yang boleh mengubah profil (termasuk account_status). Pengguna tidak dapat mengubah statusnya sendiri.
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- user_roles ----------
create policy user_roles_select_self_or_admin on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy user_roles_admin_write on public.user_roles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Admin tidak boleh mengubah / menghapus peran miliknya sendiri (mencegah eskalasi dan lock-out tidak sengaja).
create or replace function public.guard_self_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' and old.user_id = auth.uid() then
    raise exception 'Tidak dapat menghapus peran milik sendiri';
  end if;
  if tg_op = 'UPDATE' and old.user_id = auth.uid() then
    raise exception 'Tidak dapat mengubah peran atau cakupan milik sendiri';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger user_roles_guard_self before update or delete on public.user_roles
  for each row execute function public.guard_self_role_change();

-- ---------- students & lecturers (dosen tidak dapat membaca) ----------
create policy students_select on public.students for select to authenticated
  using (public.can_view_people_and_docs() and public.can_access_program(program_id));
create policy students_admin_write on public.students for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy lecturers_select on public.lecturers for select to authenticated
  using (public.can_view_people_and_docs() and public.can_access_program(program_id));
create policy lecturers_admin_write on public.lecturers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- accreditations (semua peran terautentikasi aktif dapat melihat prodi dalam cakupan) ----------
create policy accreditations_select on public.accreditations for select to authenticated
  using (public.can_access_program(program_id));
create policy accreditations_admin_write on public.accreditations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- documents ----------
create policy documents_select on public.documents for select to authenticated
  using (public.can_view_people_and_docs() and public.can_access_program(program_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (
    public.app_role_of_user() in ('admin', 'kaprodi')
    and public.can_access_program(program_id)
    and uploaded_by = auth.uid()
  );
create policy documents_admin_update_delete on public.documents for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy documents_admin_delete on public.documents for delete to authenticated
  using (public.is_admin());

-- ---------- import_jobs / import_errors ----------
create policy import_jobs_select on public.import_jobs for select to authenticated
  using (public.is_admin() or created_by = auth.uid());
create policy import_errors_select on public.import_errors for select to authenticated
  using (exists (
    select 1 from public.import_jobs j
    where j.id = import_errors.import_job_id and (public.is_admin() or j.created_by = auth.uid())
  ));

-- ---------- audit_logs: hanya admin yang dapat membaca; tidak ada kebijakan insert/update/delete ----------
create policy audit_logs_admin_select on public.audit_logs for select to authenticated
  using (public.is_admin());

-- ---------- app_settings ----------
create policy app_settings_select on public.app_settings for select to authenticated
  using (public.is_active_user());
create policy app_settings_admin_write on public.app_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
