-- The years of experience a posting asks for, so Browse can hide roles out of
-- reach for freshers without parsing every description on each page view.
-- New and updated postings get it from the ingest cron (extractYearsRequired);
-- this backfills open postings with the same rule: the smallest "N years"
-- figure between 1 and 20 in the description. Safe to run more than once.

alter table public.jobs add column if not exists years_required smallint;

update public.jobs j
set years_required = sub.y
from (
  select id,
         (select min((m)[1]::int)
            from regexp_matches(coalesce(description_text, ''),
                                '(\d{1,2})\s*(?:\+|plus)?\s*(?:-\s*\d{1,2}\s*)?years?', 'gi') as m
           where (m)[1]::int between 1 and 20) as y
  from public.jobs
  where closed_at is null
) sub
where j.id = sub.id
  and j.years_required is distinct from sub.y;

create index if not exists jobs_open_years_idx on public.jobs (years_required) where closed_at is null;
