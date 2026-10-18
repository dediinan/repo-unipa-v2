-- 0004: Admin membuat akun login lengkap dengan kata sandi (tanpa email undangan / SMTP).
-- Menggantikan admin_add_user (0003). Dijalankan di server (SECURITY DEFINER) sehingga kunci service-role TIDAK ada di frontend.
-- Aturan: surel tidak boleh didaftarkan dua kali (khususnya pada peran yang sama). Mengubah peran akun yang ada dilakukan lewat "Ubah peran".
-- CATATAN: fungsi ini menulis langsung ke auth.users/auth.identities (skema internal Supabase Auth).
-- Diuji pada PostgreSQL lokal dengan stub; belum diuji pada Supabase live. Bila login akun buatan gagal, buat akun lewat Authentication -> Users.

create extension if not exists pgcrypto with schema extensions;
drop function if exists admin_add_user(text, text, app_role, uuid, uuid);

create function admin_create_user(p_email text, p_name text, p_password text, p_role app_role, p_faculty uuid, p_program uuid)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  em text := lower(btrim(coalesce(p_email, '')));
  nm text := btrim(coalesce(p_name, ''));
  fac uuid := case when p_role = 'dekan' then p_faculty end;
  prog uuid := case when p_role in ('kaprodi', 'dosen') then p_program end;
  ex_role app_role;
  ex_found boolean;
  new_id uuid := gen_random_uuid();
begin
  if not is_admin() then raise exception 'tidak berwenang'; end if;
  if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'surel tidak valid'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'kata sandi minimal 8 karakter'; end if;
  if p_role = 'dekan' and fac is null then raise exception 'fakultas wajib untuk peran dekan'; end if;
  if p_role in ('kaprodi', 'dosen') and prog is null then raise exception 'program studi wajib untuk peran ini'; end if;
  if fac is not null and not exists (select 1 from faculties where id = fac) then raise exception 'fakultas tidak ditemukan'; end if;
  if prog is not null and not exists (select 1 from programs where id = prog) then raise exception 'program studi tidak ditemukan'; end if;

  -- surel tidak boleh dobel
  select true, ur.role into ex_found, ex_role from profiles p left join user_roles ur on ur.user_id = p.id where lower(p.email) = em limit 1;
  if ex_found then
    if ex_role = p_role then raise exception 'surel % sudah terdaftar dengan peran yang sama (%)', em, p_role; end if;
    if ex_role is null then raise exception 'surel % sudah memiliki akun tanpa peran; gunakan Ubah peran', em; end if;
    raise exception 'surel % sudah terdaftar dengan peran % ; gunakan Ubah peran', em, ex_role;
  end if;
  if exists (select 1 from auth.users where lower(email) = em) then raise exception 'surel % sudah terdaftar', em; end if;

  -- peran diterapkan oleh trigger handle_new_user saat akun dibuat (atomik: gagal = tidak ada yang tersimpan)
  insert into user_invites (email, full_name, role, faculty_id, program_id, created_by)
    values (em, nm, p_role, fac, prog, auth.uid())
    on conflict (email) do update set full_name = excluded.full_name, role = excluded.role, faculty_id = excluded.faculty_id, program_id = excluded.program_id, created_by = excluded.created_by;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', new_id, 'authenticated', 'authenticated', em, crypt(p_password, gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', nm), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), new_id, jsonb_build_object('sub', new_id::text, 'email', em, 'email_verified', true), 'email', new_id::text, now(), now(), now());
  return new_id;
end $$;
revoke all on function admin_create_user(text, text, text, app_role, uuid, uuid) from public, anon;
grant execute on function admin_create_user(text, text, text, app_role, uuid, uuid) to authenticated;

-- Muat ulang cache skema API agar fungsi baru langsung terlihat
notify pgrst, 'reload schema';
