-- Onboarding: the facts every application form asks for, collected once.
--
-- Everything here is tenant data already covered by the existing RLS policies
-- on profiles / user_preferences / matches, so no new policies are needed.

alter table profiles
  add column if not exists address_line  text,
  add column if not exists city          text,
  add column if not exists state         text,
  add column if not exists postal_code   text,
  add column if not exists expected_salary text;

alter table user_preferences
  add column if not exists levels       text[] not null default '{}',
  add column if not exists onboarded_at timestamptz;

-- A user can keep a job for later without it entering the apply queue.
alter table matches
  add column if not exists saved boolean not null default false;

-- Saved jobs are read as their own list, so give that read path an index
-- rather than making it scan every scored row the user has.
create index if not exists matches_saved_idx
  on matches (user_id, created_at desc) where saved;
