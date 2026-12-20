-- Remove boards that are not an employer's own careers page (aggregators,
-- freelance marketplaces, mass gig postings). Mirrors EXCLUDED_BOARDS in
-- src/lib/boards.ts. Safe to run more than once.
--
-- History stays: jobs someone applied to or saved are kept (closed, not
-- deleted). Unacted matches disappear and waiting applications are cancelled.

with gone as (
  update public.companies
  set active = false
  where (provider::text, board_slug) in (
    ('lever', 'jobgether'),
    ('greenhouse', 'remotewoman'),
    ('lever', 'toptal'),
    ('ashby', 'braintrust'),
    ('ashby', 'mercor'),
    ('lever', 'tsmg')
  )
  returning id
),
closed as (
  update public.jobs j
  set closed_at = coalesce(j.closed_at, now())
  where j.company_id in (select id from gone)
  returning j.id
),
cancelled as (
  update public.applications a
  set status = 'abandoned',
      last_error = 'Removed: this listing came from a job aggregator, not the employer.'
  where a.status = 'queued'
    and a.job_id in (select id from closed)
  returning a.id
)
delete from public.matches m
where m.job_id in (select id from closed)
  and m.status in ('new', 'skipped')
  and not m.saved;
