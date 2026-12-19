import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeCron } from '@/lib/cron';
import { scoreBatch, type ScorableJob, type UserCriteria } from '@/lib/match/pipeline';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * Score recent jobs for every user who has a resume.
 *
 * Writes matches, and enqueues applications only for users who turned
 * auto-apply on AND whose match cleared every gate in the pipeline. The daily
 * cap is not enforced here on purpose — it is enforced at claim time in the
 * database, which is the only place that cannot be raced.
 */
export async function GET(request: NextRequest) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const supabase = createAdminClient();
  const started = Date.now();

  const { data: users, error: userErr } = await supabase
    .from('user_preferences')
    .select('user_id, titles, regions, remote_only, min_match_score, daily_cap, auto_apply, max_job_age_days, excluded_companies');

  if (userErr) return NextResponse.json({ error: userErr.message }, { status: 500 });
  if (!users?.length) return NextResponse.json({ ok: true, users: 0, matches: 0, ms: Date.now() - started });

  // One job pull shared by every user, rather than a query per user.
  //
  // Paginated with .range(), not .limit(): PostgREST caps a response at 1,000
  // rows regardless of the limit asked for, so a plain .limit(4000) silently
  // returned 1,000 and scored users against 6% of the catalogue.
  const horizon = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const PAGE = 1000;
  const MAX_JOBS = 20_000;
  const jobRows: Array<Record<string, unknown>> = [];

  for (let from = 0; from < MAX_JOBS; from += PAGE) {
    const { data: page, error: jobErr } = await supabase
      .from('jobs')
      .select('id, title, description_text, location, is_remote, posted_at, companies(name)')
      .is('closed_at', null)
      .gte('last_seen_at', horizon)
      .order('posted_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);

    if (jobErr) return NextResponse.json({ error: jobErr.message }, { status: 500 });
    if (!page?.length) break;
    jobRows.push(...page);
    if (page.length < PAGE) break;
  }

  const jobs: ScorableJob[] = jobRows.map((j) => ({
    id: j.id as string,
    title: j.title as string,
    descriptionText: (j.description_text as string | null) ?? null,
    location: (j.location as string | null) ?? null,
    isRemote: Boolean(j.is_remote),
    companyName: ((j.companies as { name?: string } | null)?.name) ?? 'Unknown',
    postedAt: (j.posted_at as string | null) ?? null,
  }));

  let totalMatches = 0;
  let totalQueued = 0;
  const perUser: Array<{ user: string; matches: number; queued: number }> = [];

  for (const u of users) {
    try {
      const { data: resume } = await supabase
        .from('resumes')
        .select('id, parsed_text, label')
        .eq('user_id', u.user_id)
        .eq('is_default', true)
        .maybeSingle();

      if (!resume?.parsed_text) continue;

      const criteria: UserCriteria = {
        titles: u.titles ?? [],
        regions: u.regions ?? [],
        remoteOnly: Boolean(u.remote_only),
        minMatchScore: u.min_match_score ?? 80,
        maxJobAgeDays: u.max_job_age_days ?? 7,
        excludedCompanies: u.excluded_companies ?? [],
      };

      // Skip anything already scored for this user; re-scoring is wasted work
      // and would churn statuses the user has already acted on.
      const { data: seen } = await supabase
        .from('matches')
        .select('job_id')
        .eq('user_id', u.user_id);
      const seenIds = new Set((seen ?? []).map((m) => m.job_id as string));
      const fresh = jobs.filter((j) => !seenIds.has(j.id));
      if (!fresh.length) continue;

      const scored = scoreBatch(fresh, resume.parsed_text, resume.label ?? '', criteria).slice(0, 200);
      if (!scored.length) continue;

      const matchRows = scored.map((m) => ({
        user_id: u.user_id,
        job_id: m.jobId,
        score: m.score,
        gaps: m.gaps,
        breakdown: {
          covered: m.coverage.covered.map((k) => k.surface),
          missing: [...m.coverage.missingMust, ...m.coverage.missingNice].map((k) => k.surface),
          ...m.coverage.breakdown,
        },
        status: m.gaps.length > 0 ? 'held' : m.autoApplyEligible ? 'new' : 'skipped',
      }));

      const { data: saved, error: matchErr } = await supabase
        .from('matches')
        .upsert(matchRows, { onConflict: 'user_id,job_id', ignoreDuplicates: true })
        .select('id, job_id, status');

      if (matchErr) {
        console.error(`match write failed for ${u.user_id}`, matchErr.message);
        continue;
      }

      totalMatches += saved?.length ?? 0;
      let queued = 0;

      if (u.auto_apply && saved?.length) {
        const eligible = new Map(scored.filter((m) => m.autoApplyEligible).map((m) => [m.jobId, m.score]));

        // Respect the daily cap: count what is already queued or sent today
        // and only add up to the remainder, best scores first.
        const since = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
        const { count: today } = await supabase
          .from('applications')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', u.user_id)
          .gte('queued_at', since);
        const room = Math.max(0, (u.daily_cap ?? 20) - (today ?? 0));

        const toQueue = saved
          .filter((m) => m.status === 'new' && eligible.has(m.job_id as string))
          .sort((a, b) => (eligible.get(b.job_id as string) ?? 0) - (eligible.get(a.job_id as string) ?? 0))
          .slice(0, room);

        if (toQueue.length) {
          const { data: queuedRows, error: qErr } = await supabase
            .from('applications')
            .upsert(
              toQueue.map((m) => ({
                user_id: u.user_id,
                job_id: m.job_id,
                match_id: m.id,
                resume_id: resume.id,
                status: 'queued' as const,
              })),
              { onConflict: 'user_id,job_id', ignoreDuplicates: true }
            )
            .select('id');
          if (qErr) console.error(`enqueue failed for ${u.user_id}`, qErr.message);
          queued = queuedRows?.length ?? 0;
          totalQueued += queued;
        }
      }

      perUser.push({ user: u.user_id as string, matches: saved?.length ?? 0, queued });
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
