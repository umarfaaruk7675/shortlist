-- Years of experience each posting asks for, so Browse jobs can hide roles
-- out of reach for students and freshers. New postings get it from the
-- ingest cron; this fills in the open ones with the same rule (the smallest
-- "N years" figure from 1 to 20 in the description). Safe to run again.

alter table public.jobs add column if not exists years_required smallint;

update public.jobs j
set years_required = sub.y
from (
  select id,
         (select min((m)[1]::int)
            from regexp_matches(coalesce(description_text, ''),
                                '(\d{1,2})\s*(?:\+|plus)?\s*(?:-\s*\d{1,2}\s*)?years?(?!\s*(?:ago|old))', 'gi') as m
           where (m)[1]::int between 1 and 20) as y
  from public.jobs
  where closed_at is null
) sub
where j.id = sub.id
  and j.years_required is distinct from sub.y;

create index if not exists jobs_open_years_idx on public.jobs (years_required) where closed_at is null;
