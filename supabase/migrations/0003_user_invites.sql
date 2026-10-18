-- 0003: Admin menambah pengguna + hak akses.
-- Catatan keamanan: akun login (auth.users) TIDAK dapat dibuat dari browser tanpa service-role key (yang tidak boleh ada di frontend).
-- Karena itu Admin "mendaftarkan" surel + peran + cakupan. Jika akun sudah ada, peran langsung berlaku;
-- jika belum, pendaftaran menunggu (user_invites) dan otomatis berlaku saat akun dengan surel itu dibuat
-- (Supabase -> Authentication -> Users -> Add user / Invite).

create table user_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null default '',
  role app_role not null,
  faculty_id uuid references faculties (id) on delete restrict,
  program_id uuid references programs (id) on delete restrict,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invite_email_lower check (email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  constraint invite_scope_matches_role check (
    role in ('admin', 'pimpinan')
    or (role = 'dekan' and faculty_id is not null)
    or (role in ('kaprodi', 'dosen') and program_id is not null)
  )
);
create unique index user_invites_email_key on user_invites (email);
alter table user_invites enable row level security;
create policy user_invites_admin on user_invites for all to authenticated using (is_admin()) with check (is_admin());
create trigger audit_user_invites after insert or update or delete on user_invites for each row execute function audit_row();

-- Tambah/atur pengguna. Mengembalikan 'assigned' (akun sudah ada, peran langsung berlaku) atau 'pending' (menunggu akun dibuat).
create function admin_add_user(p_email text, p_name text, p_role app_role, p_faculty uuid, p_program uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  em text := lower(btrim(coalesce(p_email, '')));
  pid uuid;
  fac uuid := case when p_role = 'dekan' then p_faculty end;
  prog uuid := case when p_role in ('kaprodi', 'dosen') then p_program end;
begin
  if not is_admin() then raise exception 'tidak berwenang'; end if;
  if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'surel tidak valid'; end if;
  if p_role = 'dekan' and fac is null then raise exception 'fakultas wajib untuk peran dekan'; end if;
  if p_role in ('kaprodi', 'dosen') and prog is null then raise exception 'program studi wajib untuk peran ini'; end if;
  if fac is not null and not exists (select 1 from faculties where id = fac) then raise exception 'fakultas tidak ditemukan'; end if;
  if prog is not null and not exists (select 1 from programs where id = prog) then raise exception 'program studi tidak ditemukan'; end if;

  select id into pid from profiles where lower(email) = em;
  if pid is not null then
    if pid = auth.uid() then raise exception 'tidak boleh mengubah peran sendiri'; end if;
    if coalesce(btrim(p_name), '') <> '' then update profiles set full_name = btrim(p_name) where id = pid and coalesce(full_name, '') = ''; end if;
    insert into user_roles (user_id, role, faculty_id, program_id) values (pid, p_role, fac, prog)
      on conflict (user_id) do update set role = excluded.role, faculty_id = excluded.faculty_id, program_id = excluded.program_id;
    delete from user_invites where email = em;
    return 'assigned';
  end if;

  insert into user_invites (email, full_name, role, faculty_id, program_id, created_by)
    values (em, coalesce(btrim(p_name), ''), p_role, fac, prog, auth.uid())
    on conflict (email) do update set full_name = excluded.full_name, role = excluded.role, faculty_id = excluded.faculty_id, program_id = excluded.program_id, created_by = excluded.created_by;
  return 'pending';
end $$;
revoke all on function admin_add_user(text, text, app_role, uuid, uuid) from public, anon;
grant execute on function admin_add_user(text, text, app_role, uuid, uuid) to authenticated;

-- Akun baru: terapkan pendaftaran Admin bila ada; selain itu TETAP tanpa peran (gagal-tertutup)
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv user_invites%rowtype;
begin
  select * into inv from user_invites where email = lower(new.email);
  insert into profiles (id, email, full_name)
    values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), inv.full_name, ''));
  if inv.id is not null then
    insert into user_roles (user_id, role, faculty_id, program_id) values (new.id, inv.role, inv.faculty_id, inv.program_id);
    delete from user_invites where id = inv.id;
  end if;
  return new;
end $$;
