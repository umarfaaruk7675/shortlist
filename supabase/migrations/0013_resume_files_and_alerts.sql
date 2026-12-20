-- Keep each user's original resume file so Profile can show it as it is.
-- Private bucket; a user can only touch files under a folder named with their own id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880,
        array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "resume files: own read" on storage.objects;
drop policy if exists "resume files: own insert" on storage.objects;
drop policy if exists "resume files: own update" on storage.objects;
drop policy if exists "resume files: own delete" on storage.objects;

create policy "resume files: own read" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "resume files: own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "resume files: own update" on storage.objects for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "resume files: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

-- New job alerts: an email when new matching jobs arrive (on by default).
alter table user_preferences add column if not exists job_alerts boolean not null default true;
alter table user_preferences add column if not exists last_alert_at timestamptz;
