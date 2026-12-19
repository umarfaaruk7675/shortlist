-- Fixes from the December 2026 full-code audit. Safe to run more than once.
--
-- 1. Board rotation columns and RPC the ingest cron already uses. Production
--    got these outside the migration files; a fresh database did not.
-- 2. The match-sync trigger only touches a match owned by the same user.
-- 3. claim_applications only hands out work the user still wants:
--    auto apply on, match not passed, company not excluded, job still open,
--    and never more than today's remaining daily cap (running rows count).
-- 4. prune_old_jobs keeps any job that application history or a saved or
--    active match points at, so retention never deletes the tracker.
-- 5. close_missing_postings closes jobs a board stopped listing.

-- 1 -------------------------------------------------------------------------
alter table public.companies add column if not exists active boolean not null default true;
alter table public.companies add column if not exists last_polled_at timestamptz;
alter table public.companies add column if not exists consecutive_failures integer not null default 0;
create index if not exists companies_rotation_idx
  on public.companies (last_polled_at nulls first) where active;

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'increment_board_failure'
  ) then
    execute $f$
      create function public.increment_board_failure(p_company_id uuid)
      returns void
      language sql
      volatile
      security definer
      set search_path = ''
      as $body$
        update public.companies
        set consecutive_failures = consecutive_failures + 1,
            active = case when consecutive_failures + 1 >= 5 then false else active end
        where id = p_company_id;
      $body$
    $f$;
    execute 'revoke execute on function public.increment_board_failure(uuid) from public, anon, authenticated';
  end if;
end $$;

-- 2 -------------------------------------------------------------------------
create or replace function public.sync_match_on_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.match_id is null then
    return new;
  end if;

  update public.matches
  set status = case new.status
                 when 'submitted'   then 'applied'::public.match_status
                 when 'needs_human' then 'held'::public.match_status
                 else status
               end
  where id = new.match_id
    and user_id = new.user_id;   -- never another user's match

  return new;
end;
$$;

-- 3 -------------------------------------------------------------------------
-- Rows a worker may take right now for a given user.
create or replace function public.application_allowed(p_app_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.applications a
    join public.user_preferences p on p.user_id = a.user_id
    join public.jobs j on j.id = a.job_id
    join public.companies co on co.id = j.company_id
    left join public.matches m on m.id = a.match_id
    where a.id = p_app_id
      and p.auto_apply
      and j.closed_at is null
      and (m.id is null or m.status not in ('dismissed', 'skipped'))
      and not exists (
        select 1 from unnest(p.excluded_companies) x
        where lower(btrim(x)) = lower(btrim(co.name))
      )
  );
$$;

revoke execute on function public.application_allowed(uuid) from public, anon, authenticated;

drop function if exists public.claim_applications(text, int);

create function public.claim_applications(
  p_worker_id text,
  p_batch_size int default 5
)
returns setof public.applications
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  -- One claim at a time, so two workers cannot both spend a user's last slot.
  perform pg_advisory_xact_lock(hashtext('claim_applications'));

  -- Work the user no longer wants is cancelled rather than left to sit.
  update public.applications a
  set status = 'abandoned',
      last_error = coalesce(a.last_error, 'Cancelled: auto apply off, job passed, company excluded or job closed')
  where a.status = 'queued'
    and not public.application_allowed(a.id)
    and exists (
      -- Only cancel for reasons the user chose or the job closing; a user who
      -- merely paused auto apply keeps their queue.
      select 1
      from public.user_preferences p
      join public.jobs j on j.id = a.job_id
      join public.companies co on co.id = j.company_id
      left join public.matches m on m.id = a.match_id
      where p.user_id = a.user_id
        and (
          j.closed_at is not null
          or m.status in ('dismissed', 'skipped')
          or exists (select 1 from unnest(p.excluded_companies) x where lower(btrim(x)) = lower(btrim(co.name)))
        )
    );

  with room as (
    select p.user_id,
           p.daily_cap
             - public.applications_today(p.user_id)
             - (select count(*) from public.applications r
                where r.user_id = p.user_id and r.status = 'running')::int as left_today
    from public.user_preferences p
    where p.auto_apply
  ),
  ranked as (
    select c.id, c.queued_at,
           row_number() over (partition by c.user_id order by c.queued_at) as n,
           room.left_today
    from public.applications c
    join room on room.user_id = c.user_id
    where c.status = 'queued'
      and c.attempts < 3
      and room.left_today > 0
      and public.application_allowed(c.id)
  )
  select array_agg(id order by queued_at)
  into v_ids
  from (
    select id, queued_at from ranked
    where n <= left_today
    order by queued_at
    limit p_batch_size
  ) pick;

  if v_ids is null then
    return;
  end if;

  return query
  update public.applications a
  set status     = 'running',
      claimed_at = now(),
      claimed_by = p_worker_id,
      attempts   = a.attempts + 1
  where a.id = any(v_ids)
    and a.status = 'queued'
  returning a.*;
end;
$$;

revoke execute on function public.claim_applications(text, int) from public, anon, authenticated;

-- 4 -------------------------------------------------------------------------
create or replace function public.prune_old_jobs(p_cutoff timestamptz)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.jobs j
    where (j.posted_at < p_cutoff or (j.posted_at is null and j.first_seen_at < p_cutoff))
      and not exists (select 1 from public.applications a where a.job_id = j.id)
      and not exists (
        select 1 from public.matches m
        where m.job_id = j.id
          and (m.saved or m.status in ('queued', 'held', 'applied'))
      )
    returning 1
  )
  select count(*)::int from gone;
$$;

revoke execute on function public.prune_old_jobs(timestamptz) from public, anon, authenticated;

-- 5 -------------------------------------------------------------------------
-- Called only after a board fetch succeeded. An empty list closes everything
-- that board had open.
create or replace function public.close_missing_postings(p_company_id uuid, p_seen text[])
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with closed as (
    update public.jobs
    set closed_at = now()
    where company_id = p_company_id
      and closed_at is null
      and not (ats_job_id = any(coalesce(p_seen, '{}')))
    returning 1
  )
  select count(*)::int from closed;
$$;

revoke execute on function public.close_missing_postings(uuid, text[]) from public, anon, authenticated;

-- 6 -------------------------------------------------------------------------
-- The worker writes confirmation_ref = 'pending-submit' just before clicking
-- submit. If it dies after that, the application may already be with the
-- employer, so the reaper hands it to the user instead of retrying it.
create or replace function public.requeue_stale_claims(p_older_than interval default '15 minutes')
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with revived as (
    update public.applications
    set status = case
                   when confirmation_ref = 'pending-submit' then 'needs_human'::public.application_status
                   when attempts >= 3 then 'failed'::public.application_status
                   else 'queued'::public.application_status
                 end,
        needs_human_reason = case
                   when confirmation_ref = 'pending-submit'
                   then 'The worker stopped right after submitting. Check your email or the employer site to see whether it went through.'
                   else needs_human_reason
                 end,
        claimed_at = null,
        claimed_by = null,
        last_error = coalesce(last_error, 'worker timed out')
    where status = 'running'
      and claimed_at < now() - p_older_than
    returning 1
  )
  select count(*)::int from revived;
$$;

revoke execute on function public.requeue_stale_claims(interval) from public, anon, authenticated;

-- 7 -------------------------------------------------------------------------
-- "Today" is UTC midnight whatever the session time zone, matching the app.
create or replace function public.applications_today(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.applications
  where user_id = p_user_id
    and status = 'submitted'
    and submitted_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc');
$$;

revoke execute on function public.applications_today(uuid) from public, anon, authenticated;
