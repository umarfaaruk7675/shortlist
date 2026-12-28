import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeCron } from '@/lib/cron';
import { listJobsSafe } from '@/lib/ats/connectors';
import { EXCLUDED_BOARDS, SEED_BOARDS } from '@/lib/boards';
import { extractYearsRequired } from '@/lib/match/keywords';
import { adzunaConfigured } from '@/lib/ats/connectors';
import type { AtsProvider } from '@/lib/ats/types';

/** A board the ingest should fetch this run. */
function pollable(c: { provider: string; board_slug: string }): boolean {
  if (EXCLUDED_BOARDS.has(`${c.provider}:${c.board_slug}`)) return false;
  // Employer posts and Adzuna's per-employer rows are never fetched; Adzuna
  // category boards only once its keys are set.
  if (c.provider === 'direct' || c.board_slug.startsWith('co:')) return false;
  if (c.provider === 'adzuna' && !adzunaConfigured()) return false;
  return true;
}

/** "Acme Pvt. Ltd" -> "acme-pvt-ltd", for one company row per Adzuna employer. */
function employerSlug(name: string): string {
  return `co:${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'unnamed'}`;
}

export const runtime = 'nodejs';
export const maxDuration = 300;

/** Delete jobs older than `cutoff` in small steps. Returns how many went. */
async function pruneInSteps(supabase: ReturnType<typeof createAdminClient>, cutoff: string, budgetMs: number): Promise<number> {
  const started = Date.now();
  let step = 400;
  let floor: string | null = null;
  let total = 0;
  while (Date.now() - started < budgetMs) {
    // The date `step` rows on from the last stop; the real cutoff once fewer
    // than that are left (that call also takes old jobs with no posting date).
    let q = supabase.from('jobs').select('posted_at').lt('posted_at', cutoff).order('posted_at', { ascending: true });
    if (floor) q = q.gt('posted_at', floor);
    const { data, error: findErr } = await q.range(step, step);
    if (findErr) { console.error('retention prune stopped', findErr.message); break; }
    const next = (data?.[0]?.posted_at as string | undefined) ?? null;
    const { data: gone, error } = await supabase.rpc('prune_old_jobs', { p_cutoff: next ?? cutoff });
    if (error) {
      if (step > 25) { step = Math.floor(step / 4); continue; }
      console.error('retention prune stopped', error.message);
      break;
    }
    total += typeof gone === 'number' ? gone : 0;
    if (!next) break;
    floor = next;
  }
  return total;
}

/**
 * Pull fresh postings from every known board.
 *
 * Boards are processed in small concurrent groups: sequential would not finish
 * inside the function timeout, and unbounded parallelism would hammer the ATS
 * providers whose free endpoints we depend on.
 */
export async function GET(request: NextRequest) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const supabase = createAdminClient();
  const started = Date.now();

  // Retention. Without this the catalogue only ever grows: the first month
  // put 64,000 jobs and 542 MB into a 500 MB database, and 42,000 of those
  // were already too old for any feed to show. The app never looks past 30
  // days, so neither does storage.
  // Jobs that application history or a saved/active match points at are kept:
  // deleting them would cascade away the user's tracker. prune_old_jobs (0008)
  // enforces that in SQL.
  //
  // One call for everything ran past the 8 second statement limit, deleted
  // nothing and left 21,000 rows behind. So walk forward from the oldest
  // posting a few hundred rows at a time; whatever is left waits for next run.
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const pruned = await pruneInSteps(supabase, cutoff, 90_000);

  // Rate-limit counters only matter inside their window; clear the old ones.
  const { error: rlErr } = await supabase.rpc('prune_rate_limits');
  if (rlErr) console.error('rate limit prune skipped', rlErr.message);

  // Boards blocked after their jobs were stored (aggregators, gig platforms):
  // close what is still open, so it leaves every feed on the next run.
  for (const key of EXCLUDED_BOARDS) {
    const [provider, slug] = key.split(':');
    const { data: blocked } = await supabase.from('companies').select('id').eq('provider', provider!).eq('board_slug', slug!);
    for (const c of blocked ?? []) {
      await supabase.from('jobs').update({ closed_at: new Date().toISOString() }).eq('company_id', c.id).is('closed_at', null)
        .then(({ error }) => { if (error) console.error('blocked board close skipped', error.message); });
    }
  }

  // Adzuna jobs and employer posts are not re-listed by a board, so they close
  // by age: Adzuna after 14 days, employer posts after the 30 days promised.
  await supabase.from('jobs').update({ closed_at: new Date().toISOString() })
    .eq('provider', 'adzuna').is('closed_at', null).lt('posted_at', new Date(Date.now() - 14 * 86_400_000).toISOString())
    .then(({ error }) => { if (error) console.error('adzuna close skipped', error.message); });
  await supabase.from('jobs').update({ closed_at: new Date().toISOString() })
    .eq('provider', 'direct').is('closed_at', null).lt('posted_at', cutoff)
    .then(({ error }) => { if (error) console.error('direct close skipped', error.message); });

  // Leave headroom under Vercel's 300s ceiling so the run can always finish
  // writing and return a summary rather than being killed mid-upsert.
  const TIME_BUDGET_MS = 240_000;
  const MAX_BOARDS_PER_RUN = 400;
  // Blocked or unconfigured boards are filtered out after the query, so read
  // enough extra rows that they do not use up places in the run.
  const ROTATION_ROWS = MAX_BOARDS_PER_RUN + 100;

  // Rotation: stalest first, never-polled before everything. Over successive
  // runs the whole catalogue cycles instead of refreshing the same head.
  const { data: known, error: knownErr } = await supabase
    .from('companies')
    .select('id, provider, board_slug, name')
    .eq('active', true)
    .order('last_polled_at', { ascending: true, nullsFirst: true })
    .limit(ROTATION_ROWS);

  if (knownErr) {
    console.error('board rotation query failed', knownErr.message);
    return NextResponse.json({ ok: false, error: 'Board rotation query failed. Run the latest Supabase migration.' }, { status: 500 });
  }

  let boards = (known ?? []).filter(pollable).slice(0, MAX_BOARDS_PER_RUN).map((c) => ({
    id: c.id as string, provider: c.provider as AtsProvider,
    slug: c.board_slug as string, name: c.name as string,
  }));

  // Keep the catalogue in step with the seed list on every run, so boards
  // added to the file appear without a manual migration. ignoreDuplicates
  // means an existing row keeps its poll history and failure count.
  let seeded = 0;
  for (let i = 0; i < SEED_BOARDS.length; i += 500) {
    const chunk = SEED_BOARDS.slice(i, i + 500).map((b) => ({
      name: b.name, provider: b.provider, board_slug: b.slug,
    }));
    let { data, error } = await supabase
      .from('companies')
      .upsert(chunk, { onConflict: 'provider,board_slug', ignoreDuplicates: true })
      .select('id');
    // Before migration 0015 the database does not know 'workday' or 'amazon':
    // seed everything else instead of losing the whole chunk.
    if (error && /enum|ats_provider/i.test(error.message)) {
      const known = chunk.filter((b) => !['workday', 'amazon', 'direct', 'adzuna'].includes(b.provider));
      ({ data, error } = await supabase.from('companies')
        .upsert(known, { onConflict: 'provider,board_slug', ignoreDuplicates: true }).select('id'));
    }
    if (error) {
      console.error('seed chunk failed', error.message);
      break;
    }
    seeded += data?.length ?? 0;
  }

  // Re-read the rotation if seeding just introduced boards; the first query
  // ran before they existed and would otherwise skip them for a whole cycle.
  if (seeded > 0) {
    const { data: refreshed } = await supabase
      .from('companies')
      .select('id, provider, board_slug, name')
      .eq('active', true)
      .order('last_polled_at', { ascending: true, nullsFirst: true })
      .limit(ROTATION_ROWS);
    boards = (refreshed ?? []).filter(pollable).slice(0, MAX_BOARDS_PER_RUN).map((c) => ({
      id: c.id as string, provider: c.provider as AtsProvider,
      slug: c.board_slug as string, name: c.name as string,
    }));
  }

  let upserted = 0;
  const failures: Array<{ board: string; error: string; retryable: boolean }> = [];
  const CONCURRENCY = 4;
  const PARTIAL_LISTING = new Set<string>(['smartrecruiters', 'workday', 'amazon', 'adzuna']);

  let processed = 0;
  let stoppedEarly = false;

  for (let i = 0; i < boards.length; i += CONCURRENCY) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      stoppedEarly = true;
      break;
    }
    const group = boards.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      group.map(async (b) => ({ board: b, result: await listJobsSafe(b.provider, b.slug) }))
    );

    // Stamp every board in this group as polled, successful or not. A board
    // that always fails must still advance through the rotation, or it blocks
    // the queue forever at the head of the stalest-first ordering.
    processed += group.length;
    await Promise.all(
      results.map(({ board, result }) =>
        supabase
          .from('companies')
          .update(
            result.error
              ? { last_polled_at: new Date().toISOString() }
              : { last_polled_at: new Date().toISOString(), consecutive_failures: 0 }
          )
          .eq('id', board.id)
      )
    );

    for (const { board, result } of results) {
      if (result.error) {
        failures.push({ board: `${board.provider}/${board.slug}`, error: result.error, retryable: result.retryable });
        // Non-retryable means the board is gone, not merely busy. Count those
        // so retire_dead_boards() below can deactivate it.
        if (!result.retryable) {
          await supabase.rpc('increment_board_failure', { p_company_id: board.id }).then(
            () => undefined,
            () => undefined
          );
        }
        continue;
      }
      // The fetch succeeded, so anything this board no longer lists has closed.
      // Done before the empty check: an empty board closes all its postings.
      // Some connectors return only part of a board (detail caps, paging
      // limits). Absence from a partial list does not mean a posting closed,
      // so those boards age out through the 30-day prune instead.
      if (!PARTIAL_LISTING.has(board.provider)) {
        const { error: closeErr } = await supabase.rpc('close_missing_postings', {
          p_company_id: board.id,
          p_seen: result.jobs.map((j) => j.atsJobId),
        });
        if (closeErr) console.error('close missing postings failed', closeErr.message);
      }
      if (!result.jobs.length) continue;

      // Adzuna lists many employers per category: file each job under its
      // own employer (an inactive company row the rotation never polls), so
      // the feed shows the real company name.
      const employerIds = new Map<string, string>();
      if (board.provider === 'adzuna') {
        const names = [...new Set(result.jobs.map((j) => j.companyName))];
        const { data: emp, error: empErr } = await supabase.from('companies')
          .upsert(names.map((n) => ({ name: n.slice(0, 120), provider: 'adzuna', board_slug: employerSlug(n), active: false })), { onConflict: 'provider,board_slug' })
          .select('id, board_slug');
        if (empErr) { failures.push({ board: `adzuna/${board.slug}`, error: empErr.message, retryable: true }); continue; }
        const bySlug = new Map((emp ?? []).map((e) => [e.board_slug as string, e.id as string]));
        for (const n of names) { const id = bySlug.get(employerSlug(n)); if (id) employerIds.set(n, id); }
      }

      // Postings older than the retention window would be pruned again next
      // run; do not re-insert them only to delete them.
      const rows = result.jobs.filter((j) => !j.postedAt || !(new Date(j.postedAt).getTime() < Date.parse(cutoff))).map((j) => ({
        company_id: employerIds.get(j.companyName) ?? board.id,
        provider: j.provider,
        ats_job_id: j.atsJobId,
        title: j.title,
        // The raw HTML is not stored. Nothing reads it — matching, the feed
        // and the browser all use description_text — and it was 434 MB of a
        // 542 MB database on a 500 MB plan.
        description_text: j.descriptionText ? j.descriptionText.slice(0, 12_000) : null,
        location: j.location,
        country: j.country,
        is_remote: j.isRemote,
        department: j.department,
        employment_type: j.employmentType,
        salary_min: j.salaryMin,
        salary_max: j.salaryMax,
        salary_currency: j.salaryCurrency,
        apply_url: j.applyUrl,
        posted_at: j.postedAt,
        content_hash: j.contentHash,
        // Years of experience asked for, so Browse can hide roles out of reach
        // for freshers without reading every description on each page view.
        years_required: j.descriptionText ? extractYearsRequired(j.descriptionText) : null,
        last_seen_at: new Date().toISOString(),
        closed_at: null,
      }));

      // Chunked: a single statement with thousands of rows risks a timeout,
      // and one bad chunk should not lose the rest of the board.
      //
      // 200, not 500. Job descriptions run to several KB each, so a 500-row
      // upsert of a big board (Anthropic, Airwallex) exceeded Postgres's
      // statement timeout and lost the whole board. Smaller statements cost a
      // few more round trips and finish.
      // A board can list one posting twice (one per location on Workable):
      // a batch holding the same key twice fails as a whole, so keep the last.
      const unique = [...new Map(rows.map((r) => [`${r.provider}:${r.ats_job_id}`, r])).values()];
      rows.length = 0; rows.push(...unique);
      for (let k = 0; k < rows.length; k += 200) {
        const chunk = rows.slice(k, k + 200);
        let { error } = await supabase.from('jobs').upsert(chunk, { onConflict: 'provider,ats_job_id' });
        // Before migration 0014 there is no years_required column: keep ingesting.
        if (error && /years_required/.test(error.message)) {
          ({ error } = await supabase.from('jobs').upsert(chunk.map((r) => { const c: Record<string, unknown> = { ...r }; delete c.years_required; return c; }), { onConflict: 'provider,ats_job_id' }));
        }
        if (error) {
          failures.push({ board: `${board.provider}/${board.slug}`, error: error.message, retryable: true });
        } else {
          upserted += chunk.length;
        }
      }
    }
  }

  const { data: retired, error: retireErr } = await supabase.rpc('retire_dead_boards');
  if (retireErr) console.error('dead board retirement skipped', retireErr.message);

  const { count: remaining } = await supabase
    .from('companies')
    .select('*', { count: 'exact', head: true })
    .eq('active', true)
    .or(`last_polled_at.is.null,last_polled_at.lt.${new Date(started).toISOString()}`);

  return NextResponse.json({
    ok: true,
    newBoardsSeeded: seeded,
    staleJobsPruned: pruned,
    boardsPolled: processed,
    jobsUpserted: upserted,
    stoppedEarly,
    boardsStillStale: remaining ?? null,
    boardsRetired: typeof retired === 'number' ? retired : 0,
    failures: failures.slice(0, 20),
    failureCount: failures.length,
    ms: Date.now() - started,
  });
}
