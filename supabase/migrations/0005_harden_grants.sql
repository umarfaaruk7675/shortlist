-- Hardening pass, driven by Supabase's database linter against the live schema.
--
-- Postgres grants EXECUTE on a new function to PUBLIC by default, and PostgREST
-- exposes everything in the public schema as an RPC endpoint. Together that
-- means a trigger function nobody intended to be callable is reachable at
-- /rest/v1/rpc/<name> by an anonymous request. The linter caught three.

-- Trigger functions. Never meant to be called directly by anyone.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.sync_match_on_application() from public, anon, authenticated;

-- Takes a user id and returns that user's submission count. Left callable, any
-- signed-in user could enumerate anyone else's daily activity by passing their
-- uuid. Only the queue functions, which run as service_role, need it.
revoke execute on function public.applications_today(uuid) from authenticated;

-- Remaining linter findings are intentional:
--   * admin_users and rate_limits have RLS on with no policy. That is the point:
--     no policy means no access for anon or authenticated, service_role only.
--   * admin_read_documents stays callable by authenticated because it checks
--     private.is_admin() itself and raises for everyone else — the check has to
--     live inside the function, since that is also where the access is logged.
