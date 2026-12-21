import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeCron } from '@/lib/cron';
import { PREF_COLUMNS, scoreAndStore, toScorable, type PrefRow } from '@/lib/match/run';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * Score recent jobs for every user who has a resume.
 *
 * Writes matches, and enqueues applications only for users who turned
 * auto-apply on AND whose match cleared every gate in the pipeline. Queueing
 * stops at the daily cap; submissions are capped again at claim time in the
 * database, which is the only place that cannot be raced.
 *
 * Users are also scored instantly when they finish setup or edit their resume
 * or filters (lib/match/run scoreUserNow); this run catches the new jobs.
 */
export async function GET(request: NextRequest) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const supabase = createAdminClient();
  const started = Date.now();

  // Paged by user_id: PostgREST caps one response, and an unpaged read would
  // silently skip every user past the cap, every day.
  const users: PrefRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error: userErr } = await supabase
      .from('user_preferences').select(PREF_COLUMNS).order('user_id').range(from, from + 999).returns<PrefRow[]>();
    if (userErr) return NextResponse.json({ error: userErr.message }, { status: 500 });
    users.push(...(page ?? []));
    if (!page || page.length < 1000) break;
  }
  if (!users.length) return NextResponse.json({ ok: true, users: 0, matches: 0, ms: Date.now() - started });

  // One job pull shared by every user, rather than a query per user.
  //
  // Paginated with .range(), not .limit(): PostgREST caps a response at 1,000
  // rows regardless of the limit asked for.
  const horizon = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const PAGE = 1000;
  const MAX_JOBS = 20_000;
  const jobRows: Array<Record<string, unknown>> = [];

  // Keyset paging (newest first, then by id), not OFFSET: an offset query
  // re-reads every row before it, which timed out once the table grew past
  // ~40k open jobs. Each page now starts right after the last row seen.
  const COLS = 'id, title, description_text, location, is_remote, posted_at, companies(name)';
  let cursor: { posted: string; id: string } | null = null;
  while (jobRows.length < MAX_JOBS) {
    let q = supabase.from('jobs').select(COLS)
      .is('closed_at', null).gte('last_seen_at', horizon).not('posted_at', 'is', null)
      .order('posted_at', { ascending: false }).order('id', { ascending: true }).limit(PAGE);
    if (cursor) q = q.or(`posted_at.lt."${cursor.posted}",and(posted_at.eq."${cursor.posted}",id.gt.${cursor.id})`);
    const { data: page, error: jobErr } = await q;
    if (jobErr) return NextResponse.json({ error: `job pull failed: ${jobErr.message}`, pulled: jobRows.length }, { status: 500 });
    if (!page?.length) break;
    jobRows.push(...page);
    const last = page[page.length - 1] as { posted_at: string; id: string };
    cursor = { posted: last.posted_at, id: last.id };
    if (page.length < PAGE) break;
  }
  // Then postings with no date, by id, if there is room.
  let lastId: string | null = null;
  while (jobRows.length < MAX_JOBS) {
    let q = supabase.from('jobs').select(COLS)
      .is('closed_at', null).gte('last_seen_at', horizon).is('posted_at', null)
      .order('id', { ascending: true }).limit(PAGE);
    if (lastId) q = q.gt('id', lastId);
    const { data: page, error: jobErr } = await q;
    if (jobErr) return NextResponse.json({ error: `job pull failed: ${jobErr.message}`, pulled: jobRows.length }, { status: 500 });
    if (!page?.length) break;
    jobRows.push(...page);
    lastId = (page[page.length - 1] as { id: string }).id;
    if (page.length < PAGE) break;
  }

  const jobs = toScorable(jobRows);
  let totalMatches = 0;
  let totalQueued = 0;
  const perUser: Array<{ user: string; matches: number; queued: number }> = [];

  for (const u of users) {
    try {
      const r = await scoreAndStore(supabase, u, jobs);
      totalMatches += r.matches;
      totalQueued += r.queued;
      if (r.matches || r.queued) perUser.push({ user: u.user_id, ...r });
    } catch (err) {
      // One user's bad data must never stop the run for everyone else.
      console.error(`scoring run failed for ${u.user_id}`, err);
    }
  }

  return NextResponse.json({
    ok: true,
    users: users.length,
    jobsConsidered: jobs.length,
    matches: totalMatches,
    queued: totalQueued,
    perUser: perUser.slice(0, 50),
    ms: Date.now() - started,
  });
}
