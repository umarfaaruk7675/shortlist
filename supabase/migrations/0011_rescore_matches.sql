-- Scores now account for years of experience (education dates no longer count
-- as work, internships count half) and Lead/Senior titles, and a handful of
-- matched keywords no longer reads as a perfect fit. Clear the old scores so
-- the next match run scores every job again with the new rules.
--
-- Kept: saved matches, and anything applied to or in progress.
-- Waiting applications that never started are removed so they are re-queued
-- only if they still clear the bar under the new score.

delete from public.applications
where status = 'queued'
  and attempts = 0
  and confirmation_ref is distinct from 'pending-submit';

delete from public.matches
where not saved
  and status in ('new', 'skipped', 'held', 'queued')
  and not exists (
    select 1 from public.applications a
    where a.match_id = matches.id
      and a.status in ('running', 'submitted', 'needs_human', 'failed')
  );
