-- Notifications: one list per user, shown under the bell.
--
-- The database writes them itself when an application changes, so nothing can
-- change status without a note. A scheduled call adds new-match notes and, once
-- a week, asks whether there is a new skill to put on the resume.
-- Safe to run more than once.

begin;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('needs_you', 'applied', 'failed', 'matches', 'skills')),
  title text not null,
  body text,
  href text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- One note each time an application needs the user, is sent, or fails.
create or replace function public.notify_application() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  job text;
  why text;
begin
  if new.status is not distinct from old.status
     or new.status::text not in ('needs_human', 'submitted', 'failed')
     -- The user opened it themselves: no need to tell them.
     or new.needs_human_reason = 'You are finishing this one in your own browser.' then
    return new;
  end if;
  select left(j.title, 120) || coalesce(' at ' || c.name, '') into job
    from public.jobs j left join public.companies c on c.id = j.company_id where j.id = new.job_id;
  why := split_part(coalesce(new.needs_human_reason, ''), E'\n', 1);
  why := regexp_replace(why, '^No honest answer on file for "(.*?)"?$', 'Needs your answer: \1');
  insert into public.notifications (user_id, kind, title, body, href) values (
    new.user_id,
    case new.status::text when 'needs_human' then 'needs_you' when 'submitted' then 'applied' else 'failed' end,
    case new.status::text when 'needs_human' then 'Needs you: ' when 'submitted' then 'Applied: ' else 'Not applied: ' end || coalesce(job, 'a job'),
    left(nullif(case new.status::text when 'needs_human' then why when 'failed' then new.last_error else '' end, ''), 300),
    '/dashboard/applications?view=' || case new.status::text when 'needs_human' then 'needs' when 'submitted' then 'submitted' else 'failed' end
  );
  return new;
exception when others then
  -- A missing note must never stop an application from being recorded.
  raise warning 'notification skipped: %', sqlerrm;
  return new;
end;
$$;
revoke all on function public.notify_application() from public, anon, authenticated;

drop trigger if exists applications_notify on public.applications;
create trigger applications_notify after update of status on public.applications
  for each row execute function public.notify_application();

-- Called by the match run, several times a day.
create or replace function public.notify_users() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer := 0;
  m integer;
begin
  -- New good matches, at most once a day.
  insert into public.notifications (user_id, kind, title, href)
  select p.user_id, 'matches',
         case when x.found = 1 then '1 new job fits you' else x.found || ' new jobs fit you' end, '/dashboard'
  from public.user_preferences p
  cross join lateral (
    select count(*) as found from public.matches m
    join public.jobs j on j.id = m.job_id and j.closed_at is null
    where m.user_id = p.user_id and m.status::text in ('new', 'skipped', 'held', 'queued')
      and m.score >= coalesce(p.min_match_score, 80)
      and m.created_at > greatest(now() - interval '1 day', coalesce(
        (select max(k.created_at) from public.notifications k where k.user_id = p.user_id and k.kind = 'matches'), '-infinity'))
  ) x
  where p.onboarded_at is not null and x.found > 0
    and not exists (select 1 from public.notifications k
      where k.user_id = p.user_id and k.kind = 'matches' and k.created_at > now() - interval '20 hours');
  get diagnostics n = row_count;

  -- Once a week: anything new to put on the resume? Starts a week after joining.
  with due as (
    select p.user_id from public.user_preferences p
    join public.profiles r on r.id = p.user_id and r.created_at < now() - interval '7 days'
    where p.onboarded_at is not null
      and exists (select 1 from public.resumes z where z.user_id = p.user_id and z.is_default)
      and not exists (select 1 from public.notifications k
        where k.user_id = p.user_id and k.kind = 'skills' and k.created_at > now() - interval '7 days')
  ), old as (
    -- An unanswered question is replaced, not repeated.
    delete from public.notifications k using due where k.user_id = due.user_id and k.kind = 'skills' and k.read_at is null
  )
  insert into public.notifications (user_id, kind, title, body, href)
  select user_id, 'skills', 'Learned any new skills this week?', 'Add them to your resume to match more jobs.', '/dashboard?skills=1' from due;
  get diagnostics m = row_count;

  delete from public.notifications where created_at < now() - interval '90 days';
  return n + m;
end;
$$;
revoke all on function public.notify_users() from public, anon, authenticated;
grant execute on function public.notify_users() to service_role;

-- What is already waiting, once.
insert into public.notifications (user_id, kind, title, body, href)
select a.user_id, 'needs_you', 'Needs you: ' || left(j.title, 120) || coalesce(' at ' || c.name, ''),
       left(nullif(regexp_replace(split_part(coalesce(a.needs_human_reason, ''), E'\n', 1), '^No honest answer on file for "(.*?)"?$', 'Needs your answer: \1'), ''), 300),
       '/dashboard/applications?view=needs'
from public.applications a
join public.jobs j on j.id = a.job_id left join public.companies c on c.id = j.company_id
where a.status::text = 'needs_human'
  and not exists (select 1 from public.notifications k where k.user_id = a.user_id);

select public.notify_users() as added;

commit;
