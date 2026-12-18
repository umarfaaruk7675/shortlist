-- Shortlist — initial schema
-- Multi-tenant job discovery + auto-apply.
--
-- Design notes:
--   * jobs/companies are GLOBAL (ingested once, read by all users). Everything
--     else is tenant-scoped and locked down with RLS.
--   * RLS policies wrap auth.uid() in a scalar subquery so Postgres evaluates it
--     once per statement instead of once per row.
--   * Every column used by an RLS policy is indexed.
--   * The apply queue is drained with FOR UPDATE SKIP LOCKED so N workers can run
--     in parallel without blocking each other.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- enums
-- ---------------------------------------------------------------------------

create type ats_provider as enum (
  'greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'recruitee', 'other'
);

create type match_status as enum (
  'new',        -- scored, awaiting disposition
  'queued',     -- accepted for apply, sitting in the apply queue
  'held',       -- blocked on something the user must decide (missing skill/info)
  'skipped',    -- below threshold or filtered out
  'applied',    -- an application reached submitted
  'dismissed'   -- user said no
);

create type application_status as enum (
  'queued',
  'running',
  'submitted',
  'failed',
  'needs_human',   -- CAPTCHA, login wall, or an unmapped required question
  'abandoned'
);

create type tailor_mode as enum ('off', 'reword');

-- ---------------------------------------------------------------------------
-- global job catalogue
-- ---------------------------------------------------------------------------

create table companies (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  provider      ats_provider not null,
  board_slug    text not null,
  careers_url   text,
  created_at    timestamptz not null default now(),
  constraint companies_board_unique unique (provider, board_slug)
);

create table jobs (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references companies (id) on delete cascade,
  provider        ats_provider not null,
  ats_job_id      text not null,
  title           text not null,
  description     text,
  description_text text,
  location        text,
  country         text,
  is_remote       boolean not null default false,
  department      text,
  employment_type text,
  salary_min      numeric(12,2),
  salary_max      numeric(12,2),
  salary_currency text,
  apply_url       text not null,
  posted_at       timestamptz,
  first_seen_at   timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  closed_at       timestamptz,
  content_hash    text not null,
  constraint jobs_ats_unique unique (provider, ats_job_id)
);

-- "fresh jobs first" is the single hottest read path in the product.
create index jobs_open_recent_idx
  on jobs (posted_at desc nulls last)
  where closed_at is null;

create index jobs_company_idx on jobs (company_id);
create index jobs_title_trgm_idx on jobs using gin (title gin_trgm_ops);

-- Application form fields, where the ATS exposes them (Greenhouse ?questions=true).
-- The apply engine refuses to guess at a required question it has no answer for.
create table job_questions (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid not null references jobs (id) on delete cascade,
  ats_field_name  text not null,
  label           text not null,
  field_type      text not null,
  required        boolean not null default false,
  options         jsonb,
  constraint job_questions_unique unique (job_id, ats_field_name)
);

create index job_questions_job_idx on job_questions (job_id);

-- ---------------------------------------------------------------------------
-- tenant data
-- ---------------------------------------------------------------------------

create table profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text,
  email         text,
  phone         text,
  location      text,
  country       text,
  linkedin_url  text,
  website_url   text,
  work_auth     jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table resumes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  label       text not null default 'Default',
  storage_path text not null,
  parsed_text text,
  parsed      jsonb not null default '{}'::jsonb,
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint resumes_user_label_unique unique (user_id, label)
);

create index resumes_user_idx on resumes (user_id);
create unique index resumes_one_default_idx
  on resumes (user_id) where is_default;

create table user_preferences (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  titles           text[] not null default '{}',
  regions          text[] not null default '{}',
  remote_only      boolean not null default false,
  min_match_score  smallint not null default 80,
  daily_cap        smallint not null default 20,
  auto_apply       boolean not null default false,
  tailor           tailor_mode not null default 'reword',
  max_job_age_days smallint not null default 7,
  excluded_companies text[] not null default '{}',
  updated_at       timestamptz not null default now(),
  constraint prefs_score_range check (min_match_score between 0 and 100),
  constraint prefs_cap_range check (daily_cap between 0 and 200)
);

create table matches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  job_id      uuid not null references jobs (id) on delete cascade,
  score       smallint not null,
  breakdown   jsonb not null default '{}'::jsonb,
  gaps        text[] not null default '{}',
  status      match_status not null default 'new',
  created_at  timestamptz not null default now(),
  constraint matches_unique unique (user_id, job_id),
  constraint matches_score_range check (score between 0 and 100)
);

create index matches_user_feed_idx on matches (user_id, score desc, created_at desc);
create index matches_job_idx on matches (job_id);

create table applications (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  job_id            uuid not null references jobs (id) on delete cascade,
  match_id          uuid references matches (id) on delete set null,
  resume_id         uuid references resumes (id) on delete set null,
  status            application_status not null default 'queued',
  tailored_resume_path text,
  cover_letter      text,
  answers           jsonb not null default '{}'::jsonb,
  attempts          smallint not null default 0,
  last_error        text,
  needs_human_reason text,
  confirmation_ref  text,
  queued_at         timestamptz not null default now(),
  claimed_at        timestamptz,
  claimed_by        text,
  submitted_at      timestamptz,
  -- Hard guarantee: one application per user per job, enforced by the database.
  -- A retry storm or a duplicated worker cannot produce a second submission.
  constraint applications_unique unique (user_id, job_id)
);

create index applications_user_idx on applications (user_id, queued_at desc);
create index applications_job_idx on applications (job_id);
create index applications_resume_idx on applications (resume_id);
create index applications_match_idx on applications (match_id);

-- Queue drain path: only ever scans rows that are actually waiting.
create index applications_queue_idx
  on applications (queued_at)
  where status = 'queued';

-- Daily cap check: only scans successful submissions.
create index applications_submitted_idx
  on applications (user_id, submitted_at desc)
  where status = 'submitted';

create table application_events (
  id             bigserial primary key,
  application_id uuid not null references applications (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  at             timestamptz not null default now(),
  kind           text not null,
  detail         jsonb not null default '{}'::jsonb
);

create index application_events_app_idx on application_events (application_id, at desc);
create index application_events_user_idx on application_events (user_id);

-- ---------------------------------------------------------------------------
-- row level security
-- ---------------------------------------------------------------------------

alter table profiles           enable row level security;
alter table resumes            enable row level security;
alter table user_preferences   enable row level security;
alter table matches            enable row level security;
alter table applications       enable row level security;
alter table application_events enable row level security;
alter table companies          enable row level security;
alter table jobs               enable row level security;
alter table job_questions      enable row level security;

create policy profiles_own on profiles for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy resumes_own on resumes for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy prefs_own on user_preferences for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy matches_own on matches for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy applications_own on applications for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy events_own on application_events for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- The job catalogue is shared, read-only to users. Only the ingest worker
-- (service_role, which bypasses RLS) writes to it.
create policy companies_read on companies for select to authenticated using (true);
create policy jobs_read      on jobs      for select to authenticated using (true);
create policy questions_read on job_questions for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- new-user bootstrap
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
    on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id)
    on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
