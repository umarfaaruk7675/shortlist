-- A picture of each filled-in application form, so the Tracker can show
-- exactly what auto apply sent (or, in a dry run, would send).
alter table public.applications add column if not exists preview_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('previews', 'previews', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Users read only their own pictures; the worker writes with the service role.
drop policy if exists "previews: own read" on storage.objects;
create policy "previews: own read" on storage.objects for select to authenticated
  using (bucket_id = 'previews' and (storage.foldername(name))[1] = auth.uid()::text);
