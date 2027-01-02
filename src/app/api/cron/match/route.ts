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

  // Two light steps instead of one heavy one. Reading 1,000 full descriptions
  // per query timed out right after a big ingest, so first list just the ids
  // (newest first, keyset paged on the (posted_at, id) index), then fetch the
  // full rows in small batches. A timed-out query is retried once.
  const COLS = 'id, title, description_text, location, is_remote, posted_at, last_seen_at, companies(name)';
  const retry = async <T,>(run: () => PromiseLike<{ data: T | null; error: { message: string } | null }>) => {
    let r = await run();
    if (r.error && /timeout|canceling statement/i.test(r.error.message)) {
      await new Promise((ok) => setTimeout(ok, 1500));
      r = await run();
    }
    return r;
  };

  const ids: string[] = [];
  let cursor: { posted: string; id: string } | null = null;
  while (ids.length < MAX_JOBS) {
    const c = cursor;
    const { data: page, error } = await retry(() => {
      let q = supabase.from('jobs').select('id, posted_at')
        .is('closed_at', null).not('posted_at', 'is', null)
        .order('posted_at', { ascending: false }).order('id', { ascending: true }).limit(PAGE);
      if (c) q = q.or(`posted_at.lt."${c.posted}",and(posted_at.eq."${c.posted}",id.gt.${c.id})`);
      return q;
    });
    if (error) return NextResponse.json({ error: `job list failed: ${error.message}`, listed: ids.length }, { status: 500 });
    const rows = (page ?? []) as Array<{ id: string; posted_at: string }>;
    if (!rows.length) break;
    ids.push(...rows.map((r) => r.id));
    cursor = { posted: rows[rows.length - 1]!.posted_at, id: rows[rows.length - 1]!.id };
    if (rows.length < PAGE) break;
  }
  // Postings with no date come last, if there is room.
  let lastId: string | null = null;
  while (ids.length < MAX_JOBS) {
    const after = lastId;
    const { data: page, error } = await retry(() => {
      let q = supabase.from('jobs').select('id').is('closed_at', null).is('posted_at', null).order('id', { ascending: true }).limit(PAGE);
      if (after) q = q.gt('id', after);
      return q;
    });
    if (error) return NextResponse.json({ error: `job list failed: ${error.message}`, listed: ids.length }, { status: 500 });
    const rows = (page ?? []) as Array<{ id: string }>;
    if (!rows.length) break;
    ids.push(...rows.map((r) => r.id));
    lastId = rows[rows.length - 1]!.id;
    if (rows.length < PAGE) break;
  }

  // Full rows, 150 at a time (a short id list keeps the URL and the query small).
  const BATCH = 150;
  const chunks: string[][] = [];
  for (let k = 0; k < Math.min(ids.length, MAX_JOBS); k += BATCH) chunks.push(ids.slice(k, k + BATCH));
  for (let k = 0; k < chunks.length; k += 4) {
    const results = await Promise.all(chunks.slice(k, k + 4).map((chunk) => retry(() => supabase.from('jobs').select(COLS).in('id', chunk))));
    for (const { data: page, error } of results) {
      if (error) return NextResponse.json({ error: `job pull failed: ${error.message}`, pulled: jobRows.length }, { status: 500 });
      for (const r of (page ?? []) as Array<Record<string, unknown>>) {
        // Only jobs still listed in the last 30 days.
        if (typeof r.last_seen_at === 'string' && r.last_seen_at >= horizon) jobRows.push(r);
      }
    }
  }
  // Keep newest-first order for the scorer.
  const rank = new Map(ids.map((id, n) => [id, n]));
  jobRows.sort((a, b) => (rank.get(a.id as string) ?? 0) - (rank.get(b.id as string) ?? 0));

  const jobs = toScorable(jobRows);
  let totalMatches = 0;
  let totalQueued = 0;
  const perUser: Array<{ user: string; matches: number; queued: number }> = [];

  // Stop before the platform kills the function, and start at a different user
  // each day so the same people are not always the ones left out.
  const TIME_BUDGET_MS = 240_000;
  const offset = Math.floor(Date.now() / 86_400_000) % users.length;
  let skippedUsers = 0;

  for (let n = 0; n < users.length; n++) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      skippedUsers = users.length - n;
      console.error(`match run out of time; ${skippedUsers} user(s) left for the next run`);
      break;
    }
    const u = users[(offset + n) % users.length]!;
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

  // New-match notes and the weekly skills question, in each user's bell.
  const { data: notified, error: noteErr } = await supabase.rpc('notify_users');
  if (noteErr) console.error('notifications skipped', noteErr.message);

  return NextResponse.json({
    ok: true,
    notified: notified ?? 0,
    users: users.length,
    skippedUsers,
    jobsConsidered: jobs.length,
    matches: totalMatches,
    queued: totalQueued,
    perUser: perUser.slice(0, 50),
    ms: Date.now() - started,
  });
}
