-- True Talent Solutions Partners is a recruiting agency: every posting is a
-- "Client Role" for another company. Same treatment as 0010. Safe to re-run.

with gone as (
  update public.companies
  set active = false
  where provider::text = 'ashby' and board_slug = 'true-talent-solutions-partners'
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
      last_error = 'Removed: this listing came from a recruiting agency, not the employer.'
  where a.status = 'queued'
    and a.job_id in (select id from closed)
  returning a.id
)
delete from public.matches m
where m.job_id in (select id from closed)
  and m.status in ('new', 'skipped')
  and not m.saved;
