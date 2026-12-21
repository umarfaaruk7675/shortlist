-- The scoring run reads open jobs newest first, page by page, starting each
-- page right after the last (posted_at, id) it saw. This index serves that
-- order directly, so every page is fast however many jobs there are.
create index if not exists jobs_open_posted_id_idx
  on public.jobs (posted_at desc, id)
  where closed_at is null;
