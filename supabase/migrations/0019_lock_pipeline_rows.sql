-- Users can read their own pipeline rows but must not write them directly.
--
-- 0001 gave matches, applications and application_events an owner-wide
-- FOR ALL policy, so any signed-in user could call the REST API and set
-- their own application to 'submitted', reset attempts, forge a
-- confirmation_ref or delete the audit trail. Everything the app itself
-- writes goes through the service role, except two user actions that are
-- kept on purpose:
--   * matches: save / pass (status, saved)
--   * applications: cancel a queued one (queued -> abandoned)

-- matches ------------------------------------------------------------------
drop policy if exists matches_own on public.matches;
drop policy if exists matches_select_own on public.matches;
create policy matches_select_own on public.matches for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists matches_update_own on public.matches;
create policy matches_update_own on public.matches for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke insert, delete on public.matches from authenticated, anon;
revoke update on public.matches from authenticated, anon;
grant update (status, saved) on public.matches to authenticated;

-- applications -------------------------------------------------------------
drop policy if exists applications_own on public.applications;
drop policy if exists applications_select_own on public.applications;
create policy applications_select_own on public.applications for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists applications_cancel_own on public.applications;
create policy applications_cancel_own on public.applications for update to authenticated
  using ((select auth.uid()) = user_id and status = 'queued')
  with check ((select auth.uid()) = user_id and status = 'abandoned');
revoke insert, delete on public.applications from authenticated, anon;
revoke update on public.applications from authenticated, anon;
grant update (status, last_error) on public.applications to authenticated;

-- application_events -------------------------------------------------------
drop policy if exists events_own on public.application_events;
drop policy if exists events_select_own on public.application_events;
create policy events_select_own on public.application_events for select to authenticated
  using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.application_events from authenticated, anon;

-- Boards: retire after repeated failures (live copy never did) --------------
-- The live copy returns smallint, and a return type cannot be replaced in place.
drop function if exists public.increment_board_failure(uuid);
create function public.increment_board_failure(p_company_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.companies
  set consecutive_failures = consecutive_failures + 1,
      active = case when consecutive_failures + 1 >= 5 then false else active end
  where id = p_company_id;
$$;
revoke execute on function public.increment_board_failure(uuid) from public, anon, authenticated;
grant execute on function public.increment_board_failure(uuid) to service_role;

-- Deleting an account must not be blocked by admin bookkeeping -------------
alter table public.admin_users drop constraint if exists admin_users_granted_by_fkey;
alter table public.admin_users
  add constraint admin_users_granted_by_fkey foreign key (granted_by)
  references auth.users (id) on delete set null;

-- Exists only on the live project until now; the ingest cron calls it. ------
create or replace function public.retire_dead_boards(p_threshold smallint default 5)
returns integer
language sql
security definer
set search_path = ''
as $$
  with retired as (
    update public.companies
    set active = false
    where active and consecutive_failures >= p_threshold
    returning 1
  )
  select count(*)::int from retired;
$$;
revoke execute on function public.retire_dead_boards(smallint) from public, anon, authenticated;
grant execute on function public.retire_dead_boards(smallint) to service_role;
