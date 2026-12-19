-- Rate limiting counters.
-- Kept in the database because serverless instances share no memory: an
-- in-process counter resets on every cold start and enforces nothing.

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        integer not null default 0,
  primary key (key, window_start)
);

alter table public.rate_limits enable row level security;
-- No policy: service_role only.

-- Atomic increment-and-return. Doing this as select-then-update would race
-- between concurrent requests and undercount exactly when load is highest.
create or replace function public.bump_rate_limit(p_key text, p_window_start timestamptz)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.rate_limits (key, window_start, count)
  values (p_key, p_window_start, 1)
  on conflict (key, window_start)
  do update set count = public.rate_limits.count + 1
  returning count;
$$;

revoke execute on function public.bump_rate_limit(text, timestamptz) from public, anon, authenticated;

-- Old windows are dead weight; the cron calls this daily.
create or replace function public.prune_rate_limits()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.rate_limits where window_start < now() - interval '2 days' returning 1
  )
  select count(*)::int from gone;
$$;

revoke execute on function public.prune_rate_limits() from public, anon, authenticated;
