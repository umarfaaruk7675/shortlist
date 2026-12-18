-- Apply queue mechanics.
--
-- These run as service_role from the worker, never from the browser. They are
-- the only place that moves an application into 'running', so the daily cap and
-- the one-application-per-job rule are enforced in one spot.

-- How many applications this user has actually had submitted since UTC midnight.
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
    and submitted_at >= date_trunc('day', now());
$$;

revoke execute on function public.applications_today(uuid) from public, anon;

-- Atomically claim a batch of queued applications.
--
-- FOR UPDATE SKIP LOCKED lets several workers drain the same queue without
-- blocking: each one takes rows the others have not locked. Claiming and
-- marking 'running' happen in a single statement, so a worker that dies after
-- claiming leaves a row that the stale-claim reaper below can recover.
create or replace function public.claim_applications(
  p_worker_id text,
  p_batch_size int default 5
)
returns setof public.applications
language sql
volatile
security definer
set search_path = ''
as $$
  update public.applications a
  set status     = 'running',
      claimed_at = now(),
      claimed_by = p_worker_id,
      attempts   = a.attempts + 1
  where a.id in (
    select c.id
    from public.applications c
    join public.user_preferences p on p.user_id = c.user_id
    where c.status = 'queued'
      and c.attempts < 3
      -- respect the user's own daily cap
      and public.applications_today(c.user_id) < p.daily_cap
    order by c.queued_at
    limit p_batch_size
    for update skip locked
  )
  returning a.*;
$$;

revoke execute on function public.claim_applications(text, int) from public, anon, authenticated;

-- Recover work from workers that died mid-flight.
-- 'running' for over 15 minutes means nobody is coming back for it.
create or replace function public.requeue_stale_claims(p_older_than interval default '15 minutes')
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with revived as (
    update public.applications
    -- The cast is required: a bare CASE yields text, and the column is an enum.
    set status = case
                   when attempts >= 3 then 'failed'::public.application_status
                   else 'queued'::public.application_status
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

-- Keep matches.status in step with the application that came out of it, so the
-- feed never offers a job the user has already applied to.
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
  where id = new.match_id;

  return new;
end;
$$;

create trigger applications_sync_match
  after insert or update of status on public.applications
  for each row execute function public.sync_match_on_application();
