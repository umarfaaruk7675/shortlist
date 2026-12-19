-- Admin access.
--
-- The tenant policies in 0001 lock every row to its owner, which is correct and
-- must stay that way. An operator console is a second, narrower door — not a
-- loosening of the first.
--
-- Two rules shape this file:
--   1. Admin reads go through a role check in a private schema, never through a
--      policy that any authenticated user could satisfy.
--   2. Reading another person's résumé or cover letter is logged, with a reason.
--      Operational counts are not sensitive; the documents someone wrote about
--      their own career are. The console shows the first freely and makes the
--      second a deliberate, recorded act.

create schema if not exists private;

create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id)
);

alter table public.admin_users enable row level security;
-- No policy: only service_role touches this table. Admins cannot grant admin.

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users where user_id = (select auth.uid())
  );
$$;

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- operational read access
-- ---------------------------------------------------------------------------

-- Aggregates only. No résumé text, no cover letters, no answers — those are not
-- needed to run the service, so the console does not get them by default.
create or replace view public.admin_user_overview
with (security_invoker = true) as
select
  p.id                                                   as user_id,
  p.email,
  p.country,
  p.created_at                                           as joined_at,
  pr.auto_apply,
  pr.daily_cap,
  pr.min_match_score,
  count(distinct m.id) filter (where m.status = 'new')        as open_matches,
  count(distinct a.id) filter (where a.status = 'queued')     as queued,
  count(distinct a.id) filter (where a.status = 'needs_human') as needs_human,
  count(distinct a.id) filter (where a.status = 'failed')     as failed,
  count(distinct a.id) filter (where a.status = 'submitted')  as submitted_total,
  count(distinct a.id) filter (
    where a.status = 'submitted' and a.submitted_at >= date_trunc('day', now())
  )                                                           as submitted_today,
  max(a.submitted_at)                                         as last_submission
from public.profiles p
left join public.user_preferences pr on pr.user_id = p.id
left join public.matches m           on m.user_id = p.id
left join public.applications a      on a.user_id = p.id
group by p.id, p.email, p.country, p.created_at, pr.auto_apply, pr.daily_cap, pr.min_match_score;

-- security_invoker means the view runs as the caller, so the policy below is
-- what actually grants access — the view is not a way around RLS.
create policy profiles_admin_read on public.profiles
  for select to authenticated using ((select private.is_admin()));

create policy prefs_admin_read on public.user_preferences
  for select to authenticated using ((select private.is_admin()));

create policy matches_admin_read on public.matches
  for select to authenticated using ((select private.is_admin()));

-- Note the column list is not restricted here; the console must select only
-- operational columns. The audit requirement below covers the rest.
create policy applications_admin_read on public.applications
  for select to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- audit
-- ---------------------------------------------------------------------------

create table public.admin_access_log (
  id         bigserial primary key,
  admin_id   uuid not null references auth.users (id),
  subject_id uuid not null references auth.users (id),
  at         timestamptz not null default now(),
  resource   text not null,
  reason     text not null,
  constraint reason_not_blank check (length(btrim(reason)) >= 8)
);

create index admin_access_log_subject_idx on public.admin_access_log (subject_id, at desc);
create index admin_access_log_admin_idx   on public.admin_access_log (admin_id, at desc);

alter table public.admin_access_log enable row level security;

-- An admin may read the log but never write or amend it directly; entries are
-- written by the function below, so the record cannot be shaped after the fact.
create policy admin_log_read on public.admin_access_log
  for select to authenticated using ((select private.is_admin()));

/**
 * The only supported way to read a user's documents. It records who looked, at
 * whose records, and why, before returning anything.
 */
create or replace function public.admin_read_documents(
  p_subject uuid,
  p_reason  text
)
returns table (application_id uuid, job_title text, cover_letter text, answers jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'not authorised';
  end if;

  insert into public.admin_access_log (admin_id, subject_id, resource, reason)
  values ((select auth.uid()), p_subject, 'applications.documents', p_reason);

  return query
    select a.id, j.title, a.cover_letter, a.answers
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.user_id = p_subject
    order by a.queued_at desc;
end;
$$;

revoke execute on function public.admin_read_documents(uuid, text) from public, anon;
grant execute on function public.admin_read_documents(uuid, text) to authenticated;
