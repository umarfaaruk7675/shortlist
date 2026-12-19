-- Move pg_trgm out of the public schema (linter: extension_in_public).
--
-- Not applied automatically: dropping and recreating the extension also drops
-- the index that depends on it, so it needs a deliberate run. Harmless to apply
-- at any time — the index is rebuilt in the same transaction.
--
--   supabase db push    (or paste into the SQL editor)

drop index if exists public.jobs_title_trgm_idx;
drop extension if exists pg_trgm;
create extension if not exists pg_trgm with schema extensions;
create index jobs_title_trgm_idx on public.jobs using gin (title extensions.gin_trgm_ops);
