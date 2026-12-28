-- Deny by default.
--
-- Row level security already hides every row from signed-out visitors, but the
-- anon role still held Supabase's default table grants, so one missing policy
-- on a future table would have been enough to expose it. Nothing in the app
-- reads the database signed out (public numbers go through the server), so
-- anon gets nothing at all, and signed-in users keep only what the app uses.
-- Safe to run more than once.

begin;

-- Signed-out visitors: no access to any table, view or sequence.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Signed-in users: never these, on any table.
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Server-only tables.
revoke all on public.admin_users, public.job_posts, public.rate_limits from authenticated;

-- Read-only for signed-in users.
revoke insert, update, delete on
  public.jobs, public.companies, public.job_questions,
  public.admin_access_log, public.admin_user_overview
from authenticated;

-- Tables added later start closed: a migration must grant what it needs.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

commit;
