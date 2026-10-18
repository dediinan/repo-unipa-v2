-- 0003_storage_rpc.sql — Bucket privat, kebijakan Storage, dan fungsi RPC (impor atomik + log ekspor)

-- ---------- Storage: bucket privat ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'accreditation-documents',
  'accreditation-documents',
  false,
  10485760, -- 10 MB
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Konvensi path objek: "<program_id>/<uuid>-<nama-file-aman>". Folder pertama = program_id yang diperiksa cakupannya.
create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

create policy doc_objects_select on storage.objects for select to authenticated
  using (
    bucket_id = 'accreditation-documents'
    and public.can_view_people_and_docs()
    and public.can_access_program(public.try_uuid((storage.foldername(name))[1]))
  );

create policy doc_objects_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'accreditation-documents'
    and public.app_role_of_user() in ('admin', 'kaprodi')
    and public.can_access_program(public.try_uuid((storage.foldername(name))[1]))
  );

create policy doc_objects_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'accreditation-documents' and public.is_admin());

-- ---------- RPC: impor atomik & idempoten ----------
-- p_rows: array objek yang sudah divalidasi klien (kode fakultas/prodi, bukan UUID). Server tetap memvalidasi ulang
-- referensi dan konflik; kegagalan apa pun membatalkan SELURUH batch (transaksi fungsi) sehingga tidak ada setengah impor.
create or replace function public.commit_import(
  p_idempotency_key text,
  p_dataset public.import_dataset,
  p_file_name text,
  p_file_sha256 text,
  p_rows jsonb,
  p_errors jsonb,
  p_rows_read integer
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_job uuid;
  v_row jsonb;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_is_insert boolean;
  v_faculty uuid;
  v_program uuid;
  v_rejected integer := coalesce(jsonb_array_length(p_errors), 0);
begin
  if not public.is_admin() then
    raise exception 'Tidak berwenang melakukan impor' using errcode = '42501';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then
    raise exception 'Kunci idempotensi wajib';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows harus berupa array';
  end if;

  -- Retry dengan kunci yang sama mengembalikan job lama (tanpa menulis ulang).
  select id into v_job from public.import_jobs where idempotency_key = p_idempotency_key;
  if v_job is not null then
    return v_job;
  end if;

  insert into public.import_jobs(idempotency_key, dataset, file_name, file_sha256, created_by, status, rows_read, rows_valid, rows_rejected)
  values (p_idempotency_key, p_dataset, p_file_name, p_file_sha256, auth.uid(), 'processing', p_rows_read, jsonb_array_length(p_rows), v_rejected)
  returning id into v_job;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    if p_dataset = 'faculties' then
      insert into public.faculties(code, name) values (v_row ->> 'code', v_row ->> 'name')
      on conflict (code) do update set name = excluded.name
      returning (xmax = 0) into v_is_insert;

    elsif p_dataset = 'programs' then
      select id into v_faculty from public.faculties where code = v_row ->> 'facultyCode';
      if v_faculty is null then raise exception 'Fakultas % tidak ditemukan', v_row ->> 'facultyCode'; end if;
      insert into public.programs(code, name, faculty_id, level)
      values (v_row ->> 'code', v_row ->> 'name', v_faculty, nullif(v_row ->> 'level', ''))
      on conflict (code) do update set name = excluded.name, level = excluded.level
        where public.programs.faculty_id = excluded.faculty_id
      returning (xmax = 0) into v_is_insert;

    elsif p_dataset = 'students' then
      select id into v_program from public.programs where code = v_row ->> 'programCode';
      if v_program is null then raise exception 'Program studi % tidak ditemukan', v_row ->> 'programCode'; end if;
      insert into public.students(nim, program_id, entry_year, status)
      values (v_row ->> 'nim', v_program, (v_row ->> 'entryYear')::int, v_row ->> 'status')
      on conflict (nim) do update set entry_year = excluded.entry_year, status = excluded.status
        where public.students.program_id = excluded.program_id
      returning (xmax = 0) into v_is_insert;

    elsif p_dataset = 'lecturers' then
      select id into v_program from public.programs where code = v_row ->> 'programCode';
      if v_program is null then raise exception 'Program studi % tidak ditemukan', v_row ->> 'programCode'; end if;
      insert into public.lecturers(nidn, full_name, program_id, status)
      values (v_row ->> 'nidn', v_row ->> 'fullName', v_program, v_row ->> 'status')
      on conflict (nidn) do update set full_name = excluded.full_name, status = excluded.status
        where public.lecturers.program_id = excluded.program_id
      returning (xmax = 0) into v_is_insert;

    elsif p_dataset = 'accreditations' then
      select id into v_program from public.programs where code = v_row ->> 'programCode';
      if v_program is null then raise exception 'Program studi % tidak ditemukan', v_row ->> 'programCode'; end if;
      insert into public.accreditations(program_id, agency, rank, start_date, end_date, sk_number, renewal_status)
      values (
        v_program, v_row ->> 'agency', v_row ->> 'rank',
        nullif(v_row ->> 'startDate', '')::date, nullif(v_row ->> 'endDate', '')::date,
        v_row ->> 'skNumber', coalesce(nullif(v_row ->> 'renewalStatus', ''), 'none')::public.renewal_status
      )
      on conflict (program_id, agency, sk_number) do update
        set rank = excluded.rank, start_date = excluded.start_date, end_date = excluded.end_date,
            renewal_status = excluded.renewal_status
      returning (xmax = 0) into v_is_insert;
    end if;

    -- Jika upsert tidak menyentuh baris (konflik relasi induk), batalkan seluruh batch.
    if v_is_insert is null then
      raise exception 'Konflik data tersimpan pada baris: %', v_row::text;
    end if;
    if v_is_insert then v_inserted := v_inserted + 1; else v_updated := v_updated + 1; end if;
    v_is_insert := null;
  end loop;

  insert into public.import_errors(import_job_id, row_number, column_name, message, severity)
  select v_job, (e ->> 'rowNumber')::int, nullif(e ->> 'column', ''), e ->> 'message', coalesce(e ->> 'severity', 'error')
  from jsonb_array_elements(coalesce(p_errors, '[]'::jsonb)) e;

  update public.import_jobs
    set status = 'completed', rows_inserted = v_inserted, rows_updated = v_updated, finished_at = now()
    where id = v_job;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'import', 'import_jobs', v_job::text,
    jsonb_build_object('dataset', p_dataset, 'inserted', v_inserted, 'updated', v_updated, 'rejected', v_rejected));

  return v_job;
end;
$$;

-- Dipanggil klien SETELAH commit_import gagal (transaksi sudah rollback) agar kegagalan tercatat di riwayat.
create or replace function public.record_import_failure(
  p_idempotency_key text,
  p_dataset public.import_dataset,
  p_file_name text,
  p_file_sha256 text,
  p_rows_read integer,
  p_error_message text,
  p_errors jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_job uuid;
begin
  if not public.is_admin() then
    raise exception 'Tidak berwenang' using errcode = '42501';
  end if;
  insert into public.import_jobs(idempotency_key, dataset, file_name, file_sha256, created_by, status,
    rows_read, rows_valid, rows_rejected, error_message, finished_at)
  values (p_idempotency_key || ':failed:' || gen_random_uuid()::text, p_dataset, p_file_name, p_file_sha256, auth.uid(), 'failed',
    p_rows_read, 0, coalesce(jsonb_array_length(p_errors), 0), left(p_error_message, 1000), now())
  returning id into v_job;
  insert into public.import_errors(import_job_id, row_number, column_name, message, severity)
  select v_job, (e ->> 'rowNumber')::int, nullif(e ->> 'column', ''), e ->> 'message', coalesce(e ->> 'severity', 'error')
  from jsonb_array_elements(coalesce(p_errors, '[]'::jsonb)) e;
  return v_job;
end;
$$;

-- ---------- RPC: audit ekspor ----------
create or replace function public.log_export(p_report text, p_filters jsonb, p_row_count integer)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_active_user() or public.app_role_of_user() not in ('admin', 'pimpinan', 'dekan', 'kaprodi') then
    raise exception 'Tidak berwenang mengekspor' using errcode = '42501';
  end if;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'export', 'report', p_report, jsonb_build_object('filters', coalesce(p_filters, '{}'::jsonb), 'rows', p_row_count));
end;
$$;

revoke all on function public.commit_import(text, public.import_dataset, text, text, jsonb, jsonb, integer) from public, anon;
revoke all on function public.record_import_failure(text, public.import_dataset, text, text, integer, text, jsonb) from public, anon;
revoke all on function public.log_export(text, jsonb, integer) from public, anon;
grant execute on function public.commit_import(text, public.import_dataset, text, text, jsonb, jsonb, integer) to authenticated;
grant execute on function public.record_import_failure(text, public.import_dataset, text, text, integer, text, jsonb) to authenticated;
grant execute on function public.log_export(text, jsonb, integer) to authenticated;
