-- Questions an application form asked that only the user can answer, their
-- answers, and the ones they chose to reuse on later forms.

-- On the application: what it is waiting for, and what the user replied.
-- Users read these through the existing select policy. They cannot write them
-- directly: 0019 grants update on (status, last_error) only.
alter table public.applications add column if not exists pending_questions jsonb not null default '[]'::jsonb;
alter table public.applications add column if not exists user_answers jsonb not null default '{}'::jsonb;

create table if not exists public.saved_answers (
  user_id       uuid not null references auth.users (id) on delete cascade,
  question_key  text not null check (char_length(question_key) between 1 and 300),
  question      text not null check (char_length(question) <= 600),
  answer        text not null check (char_length(answer) between 1 and 4000),
  updated_at    timestamptz not null default now(),
  primary key (user_id, question_key)
);

alter table public.saved_answers enable row level security;

-- Read and delete your own; writing goes through the server, which checks the
-- answer against the question that was really asked.
drop policy if exists saved_answers_select_own on public.saved_answers;
create policy saved_answers_select_own on public.saved_answers for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists saved_answers_delete_own on public.saved_answers;
create policy saved_answers_delete_own on public.saved_answers for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.saved_answers from anon, authenticated;
grant select, delete on public.saved_answers to authenticated;
grant all on public.saved_answers to service_role;
