-- Impor transaksional & idempoten, nama pengunggah yang tidak dapat dipalsukan, dan audit impor.

-- Nama pengunggah diisi server dari profiles (bukan dari klien); dosen/kaprodi tidak dapat membaca profiles orang lain.
alter table documents add column uploaded_by_name text not null default '';
alter table import_jobs add column uploaded_by_name text not null default '';

create function fill_uploaded_by_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(nullif(full_name, ''), email) into new.uploaded_by_name from profiles where id = new.uploaded_by;
  return new;
end $$;
create trigger documents_fill_name before insert on documents for each row execute function fill_uploaded_by_name();
create trigger import_jobs_fill_name before insert on import_jobs for each row execute function fill_uploaded_by_name();
create trigger audit_import_jobs after insert on import_jobs for each row execute function audit_row();

-- Satu panggilan = satu transaksi: bila ada baris gagal, SELURUH impor dibatalkan (tidak ada hasil parsial).
-- p_idempotency_key: dipakai ulang oleh klien saat retry; impor sukses dengan kunci sama tidak dijalankan dua kali.
create function commit_import(
  p_idempotency_key uuid, p_dataset text, p_file_name text, p_rows jsonb,
  p_rows_read int, p_rows_rejected int, p_errors jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  v_fid uuid; v_pid uuid; v_ins boolean;
  v_added int := 0; v_updated int := 0; v_unchanged int := 0; v_total int := 0;
  v_job uuid; v_exist import_jobs%rowtype;
  e jsonb; v_cnt int := 0;
begin
  if not is_admin() then raise exception 'tidak berwenang' using errcode = '42501'; end if;
  if p_dataset not in ('faculties', 'programs', 'students', 'lecturers', 'accreditations') then raise exception 'dataset tidak dikenal: %', p_dataset; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'p_rows harus berupa array'; end if;
  if jsonb_array_length(p_rows) > 20000 then raise exception 'jumlah baris melebihi 20000'; end if;

  select * into v_exist from import_jobs where idempotency_key = p_idempotency_key and status = 'success';
  if found then
    return jsonb_build_object('job_id', v_exist.id, 'added', v_exist.rows_added, 'updated', v_exist.rows_updated, 'unchanged', v_exist.rows_unchanged, 'replayed', true);
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_total := v_total + 1; v_ins := null;
    if p_dataset = 'faculties' then
      insert into faculties (code, name) values (trim(r ->> 'code'), trim(r ->> 'name'))
      on conflict (code) do update set name = excluded.name where faculties.name is distinct from excluded.name
      returning (xmax = 0) into v_ins;

    elsif p_dataset = 'programs' then
      select id into v_fid from faculties where code = trim(r ->> 'faculty_code');
      if v_fid is null then raise exception 'baris %: fakultas "%" tidak ditemukan', v_total, r ->> 'faculty_code'; end if;
      if exists (select 1 from programs where code = trim(r ->> 'code') and faculty_id <> v_fid) then
        raise exception 'baris %: prodi "%" sudah terdaftar pada fakultas lain (konflik)', v_total, r ->> 'code'; end if;
      insert into programs (code, name, faculty_id, level)
      values (trim(r ->> 'code'), trim(r ->> 'name'), v_fid, coalesce(nullif(trim(r ->> 'level'), ''), 'S1'))
      on conflict (code) do update set name = excluded.name, level = excluded.level
        where (programs.name, programs.level) is distinct from (excluded.name, excluded.level)
      returning (xmax = 0) into v_ins;

    elsif p_dataset = 'students' then
      select id into v_pid from programs where code = trim(r ->> 'program_code');
      if v_pid is null then raise exception 'baris %: prodi "%" tidak ditemukan', v_total, r ->> 'program_code'; end if;
      if exists (select 1 from students where nim = trim(r ->> 'nim') and program_id <> v_pid) then
        raise exception 'baris %: NIM "%" sudah terdaftar pada prodi lain (konflik)', v_total, r ->> 'nim'; end if;
      insert into students (nim, full_name, program_id, status, entry_year)
      values (trim(r ->> 'nim'), trim(r ->> 'name'), v_pid, coalesce(nullif(trim(r ->> 'status'), ''), 'active'), nullif(trim(r ->> 'entry_year'), '')::int)
      on conflict (nim) do update set full_name = excluded.full_name, status = excluded.status, entry_year = excluded.entry_year
        where (students.full_name, students.status, students.entry_year) is distinct from (excluded.full_name, excluded.status, excluded.entry_year)
      returning (xmax = 0) into v_ins;

    elsif p_dataset = 'lecturers' then
      select id into v_pid from programs where code = trim(r ->> 'program_code');
      if v_pid is null then raise exception 'baris %: prodi "%" tidak ditemukan', v_total, r ->> 'program_code'; end if;
      if exists (select 1 from lecturers where nidn = trim(r ->> 'nidn') and program_id <> v_pid) then
        raise exception 'baris %: NIDN "%" sudah terdaftar pada prodi lain (konflik)', v_total, r ->> 'nidn'; end if;
      insert into lecturers (nidn, full_name, program_id) values (trim(r ->> 'nidn'), trim(r ->> 'name'), v_pid)
      on conflict (nidn) do update set full_name = excluded.full_name where lecturers.full_name is distinct from excluded.full_name
      returning (xmax = 0) into v_ins;

    else -- accreditations
      select id into v_pid from programs where code = trim(r ->> 'program_code');
      if v_pid is null then raise exception 'baris %: prodi "%" tidak ditemukan', v_total, r ->> 'program_code'; end if;
      insert into accreditations (program_id, agency, rank, start_date, end_date, sk_number, renewal_status)
      values (v_pid, trim(r ->> 'agency'), trim(r ->> 'rank'), nullif(trim(r ->> 'start_date'), '')::date, nullif(trim(r ->> 'end_date'), '')::date,
              coalesce(trim(r ->> 'sk_number'), ''), coalesce(nullif(trim(r ->> 'renewal_status'), ''), 'none')::renewal_status)
      on conflict (program_id, agency, rank, (coalesce(start_date, date '0001-01-01'))) do update
        set end_date = excluded.end_date, sk_number = excluded.sk_number, renewal_status = excluded.renewal_status
        where (accreditations.end_date, accreditations.sk_number, accreditations.renewal_status) is distinct from (excluded.end_date, excluded.sk_number, excluded.renewal_status)
      returning (xmax = 0) into v_ins;
    end if;

    if v_ins is null then v_unchanged := v_unchanged + 1;
    elsif v_ins then v_added := v_added + 1;
    else v_updated := v_updated + 1; end if;
  end loop;

  insert into import_jobs (idempotency_key, dataset, file_name, uploaded_by, status, rows_read, rows_ok, rows_rejected, rows_added, rows_updated, rows_unchanged)
  values (p_idempotency_key, p_dataset, left(p_file_name, 255), auth.uid(), 'success', greatest(p_rows_read, v_total), v_total, greatest(p_rows_rejected, 0), v_added, v_updated, v_unchanged)
  returning id into v_job;

  if p_errors is not null and jsonb_typeof(p_errors) = 'array' then
    for e in select * from jsonb_array_elements(p_errors) loop
      exit when v_cnt >= 5000;
      v_cnt := v_cnt + 1;
      insert into import_errors (job_id, row_number, column_name, message, severity)
      values (v_job, coalesce((e ->> 'row')::int, 0), left(coalesce(e ->> 'column', ''), 100), left(coalesce(e ->> 'message', ''), 500),
              case when e ->> 'severity' = 'warning' then 'warning' else 'error' end);
    end loop;
  end if;

  return jsonb_build_object('job_id', v_job, 'added', v_added, 'updated', v_updated, 'unchanged', v_unchanged, 'replayed', false);
end $$;

-- Dicatat setelah commit_import gagal (transaksinya sudah dibatalkan) agar riwayat akurat dan tidak ada "sukses palsu".
create function record_failed_import(
  p_dataset text, p_file_name text, p_rows_read int, p_rows_rejected int, p_reason text, p_errors jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_job uuid; e jsonb; v_cnt int := 0;
begin
  if not is_admin() then raise exception 'tidak berwenang' using errcode = '42501'; end if;
  if p_dataset not in ('faculties', 'programs', 'students', 'lecturers', 'accreditations') then raise exception 'dataset tidak dikenal'; end if;
  insert into import_jobs (idempotency_key, dataset, file_name, uploaded_by, status, rows_read, rows_rejected, failure_reason)
  values (gen_random_uuid(), p_dataset, left(p_file_name, 255), auth.uid(), 'failed', greatest(p_rows_read, 0), greatest(p_rows_rejected, 0), left(p_reason, 1000))
  returning id into v_job;
  if p_errors is not null and jsonb_typeof(p_errors) = 'array' then
    for e in select * from jsonb_array_elements(p_errors) loop
      exit when v_cnt >= 5000;
      v_cnt := v_cnt + 1;
      insert into import_errors (job_id, row_number, column_name, message, severity)
      values (v_job, coalesce((e ->> 'row')::int, 0), left(coalesce(e ->> 'column', ''), 100), left(coalesce(e ->> 'message', ''), 500),
              case when e ->> 'severity' = 'warning' then 'warning' else 'error' end);
    end loop;
  end if;
  return v_job;
end $$;

revoke all on function commit_import(uuid, text, text, jsonb, int, int, jsonb) from public, anon;
revoke all on function record_failed_import(text, text, int, int, text, jsonb) from public, anon;
revoke all on function log_export(text, jsonb) from public, anon;
grant execute on function commit_import(uuid, text, text, jsonb, int, int, jsonb) to authenticated;
grant execute on function record_failed_import(text, text, int, int, text, jsonb) to authenticated;
grant execute on function log_export(text, jsonb) to authenticated;
