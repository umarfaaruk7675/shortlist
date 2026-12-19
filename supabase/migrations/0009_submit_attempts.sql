-- An application whose submit button was clicked counts against the user's
-- daily cap even when no confirmation was seen (worker crash, slow employer
-- page). Until its outcome is known it may already be with the employer, so
-- the next claim must not spend that slot again. Safe to run more than once.

alter table public.applications add column if not exists submit_attempted_at timestamptz;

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
    and (
      (status = 'submitted'
        and submitted_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc'))
      or (status <> 'submitted'
        and submit_attempted_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc'))
    );
$$;

revoke execute on function public.applications_today(uuid) from public, anon, authenticated;
