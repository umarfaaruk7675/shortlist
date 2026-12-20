-- Employers posting jobs directly (verified by a code sent to their work
-- email) and Adzuna as a licensed job feed. Safe to run more than once.

alter type ats_provider add value if not exists 'direct';
alter type ats_provider add value if not exists 'adzuna';

create table if not exists public.job_posts (
  id               uuid primary key default gen_random_uuid(),
  company_name     text not null,
  company_website  text not null,
  title            text not null,
  location         text not null,
  work_mode        text not null default 'onsite',
  min_years        smallint not null default 0,
  max_years        smallint,
  salary           text,
  employment_type  text not null default 'Full time',
  description      text not null,
  apply_email      text,
  apply_url        text,
  hr_name          text not null,
  hr_email         text not null,
  code_hash        text not null,
  code_expires_at  timestamptz not null,
  attempts         smallint not null default 0,
  verified_at      timestamptz,
  job_id           uuid references public.jobs (id) on delete set null,
  ip_hash          text,
  created_at       timestamptz not null default now()
);

create index if not exists job_posts_hr_email_idx on public.job_posts (lower(hr_email), created_at desc);

-- Only the server (service role) reads or writes posts: no policies on purpose.
alter table public.job_posts enable row level security;
