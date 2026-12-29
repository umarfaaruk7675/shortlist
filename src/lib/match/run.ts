/**
 * Score jobs for users and store the results. Shared by the daily cron (every
 * user, one shared job pull) and by the instant run that follows a user
 * finishing setup or changing their resume or filters (one user, a narrow
 * job pull), so both write matches and queue applications the same way.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { passesFilters, scoreBatch, type ScorableJob, type UserCriteria } from './pipeline';

/** ATS forms the apply worker knows how to fill. */
export const AUTO_APPLY_PROVIDERS = new Set(['greenhouse', 'lever', 'ashby']);
import { levelPolicy } from './level';
import { autoEvidence, titleMatcher } from './relevance';

export interface PrefRow {
  user_id: string;
  titles: string[] | null;
  regions: string[] | null;
  remote_only: boolean | null;
  min_match_score: number | null;
  daily_cap: number | null;
  auto_apply: boolean | null;
  max_job_age_days: number | null;
  excluded_companies: string[] | null;
  levels: string[] | null;
}

export const PREF_COLUMNS =
  'user_id, titles, regions, remote_only, min_match_score, daily_cap, auto_apply, max_job_age_days, excluded_companies, levels';

const JOB_COLUMNS = 'id, title, description_text, location, is_remote, posted_at, companies(name)';

export function toScorable(rows: Array<Record<string, unknown>>): ScorableJob[] {
  return rows.map((j) => ({
    id: j.id as string,
    title: j.title as string,
    descriptionText: (j.description_text as string | null) ?? null,
    location: (j.location as string | null) ?? null,
    isRemote: Boolean(j.is_remote),
    companyName: ((j.companies as { name?: string } | null)?.name) ?? 'Unknown',
    postedAt: (j.posted_at as string | null) ?? null,
  }));
}

export function criteriaOf(u: PrefRow): UserCriteria {
  return {
    titles: u.titles ?? [],
    regions: u.regions ?? [],
    remoteOnly: Boolean(u.remote_only),
    minMatchScore: u.min_match_score ?? 80,
    maxJobAgeDays: u.max_job_age_days ?? 7,
    excludedCompanies: u.excluded_companies ?? [],
    levels: u.levels ?? [],
  };
}

export interface UserRunResult { matches: number; queued: number }

/** Score `jobs` for one user, write new matches, and queue what auto-apply allows. */
export async function scoreAndStore(
  supabase: SupabaseClient,
  u: PrefRow,
  jobs: ScorableJob[]
): Promise<UserRunResult> {
  const { data: resume } = await supabase
    .from('resumes')
    .select('id, parsed_text, parsed')
    .eq('user_id', u.user_id)
    .eq('is_default', true)
    .maybeSingle();
  if (!resume?.parsed_text) return { matches: 0, queued: 0 };

  // Skip anything already scored for this user; re-scoring is wasted work and
  // would churn statuses the user has already acted on. Paged: PostgREST caps
  // a response, and a truncated list would re-offer old jobs forever.
  const seenIds = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data: page, error } = await supabase
      .from('matches').select('job_id').eq('user_id', u.user_id)
      .order('job_id').range(from, from + 999);
    if (error) { console.error(`seen matches read failed for ${u.user_id}`, error.message); return { matches: 0, queued: 0 }; }
    for (const m of page ?? []) seenIds.add(m.job_id as string);
    if (!page || page.length < 1000) break;
  }
  const fresh = jobs.filter((j) => !seenIds.has(j.id));
  // Title credit goes to what the candidate is: the builder headline, else the
  // titles they asked for. Never the storage label ("Default").
  const headline = ((resume.parsed as { builder?: { headline?: string } } | null)?.builder?.headline ?? '').trim();
  const candidateTitle = headline || (u.titles ?? []).join(' / ');
  // Freshers never see roles out of reach (Lead titles, 3+ years asked).
  const policy = levelPolicy(u.levels, resume.parsed_text);
  const criteria = { ...criteriaOf(u), maxYearsAsked: policy.maxYearsAsked, hideSenior: policy.hideSenior };
  const scored = fresh.length ? scoreBatch(fresh, resume.parsed_text, candidateTitle, criteria).slice(0, 200) : [];

  let stored = 0;
  if (scored.length) {
    const { data: saved, error: matchErr } = await supabase
      .from('matches')
      .upsert(
        scored.map((m) => ({
          user_id: u.user_id,
          job_id: m.jobId,
          score: m.score,
          gaps: m.gaps,
          breakdown: {
            covered: m.coverage.covered.map((k) => k.surface),
            missing: [...m.coverage.missingMust, ...m.coverage.missingNice].map((k) => k.surface),
            ...m.coverage.breakdown,
            evidence: m.evidence,
          },
          // 'new' means it cleared every auto-apply gate when scored.
          status: m.gaps.length > 0 ? 'held' : m.autoApplyEligible ? 'new' : 'skipped',
        })),
        { onConflict: 'user_id,job_id', ignoreDuplicates: true }
      )
      .select('id');
    if (matchErr) throw new Error(`match write failed: ${matchErr.message}`);
    stored = saved?.length ?? 0;
  }

  const queued = u.auto_apply ? await queueEligible(supabase, u, resume.id as string) : 0;
  return { matches: stored, queued };
}

/**
 * Queue the user's best eligible matches, old and new, up to what is left of
 * today's cap. Covers matches scored before auto apply was switched on.
 * Submissions are capped again at claim time in the database.
 */
export async function queueEligible(supabase: SupabaseClient, u: PrefRow, resumeId: string): Promise<number> {
  const since = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
  // Count what is waiting or running plus what was submitted today, however
  // long ago it was queued. A failed count stops queueing rather than
  // treating the user as having used nothing.
  const [{ count: waiting, error: wErr }, { count: sentToday, error: sErr }] = await Promise.all([
    supabase.from('applications').select('*', { count: 'exact', head: true })
      .eq('user_id', u.user_id).in('status', ['queued', 'running']),
    supabase.from('applications').select('*', { count: 'exact', head: true })
      .eq('user_id', u.user_id).eq('status', 'submitted').gte('submitted_at', since),
  ]);
  if (wErr || sErr) {
    console.error(`queue capacity check failed for ${u.user_id}`, (wErr ?? sErr)!.message);
    return 0;
  }
  const room = Math.max(0, (u.daily_cap ?? 20) - (waiting ?? 0) - (sentToday ?? 0));
  if (!room) return 0;

  const { data: candidates } = await supabase
    .from('matches')
    .select('id, job_id, score, breakdown, jobs(id, title, location, is_remote, posted_at, closed_at, provider, companies(name))')
    .eq('user_id', u.user_id)
    // 'skipped' means "no gaps, only below the score bar when scored": once
    // the user lowers the bar those count too. 'held' (gaps) and 'dismissed'
    // (the user said no) never do.
    .in('status', ['new', 'skipped'])
    .gte('score', u.min_match_score ?? 80)
    .order('score', { ascending: false })
    .limit(200);

  // The same filter scoring uses, against today's preferences: a match scored
  // before the user excluded a company or changed titles must not slip through.
  const criteria = criteriaOf(u);
  const titles = titleMatcher(criteria.titles);
  // A job that already has an application (any status) can never be queued
  // again; leaving it in would take the same slot on every run.
  const jobIds = (candidates ?? []).map((m) => m.job_id as string);
  const { data: existing, error: exErr } = jobIds.length
    ? await supabase.from('applications').select('job_id').eq('user_id', u.user_id).in('job_id', jobIds)
    : { data: [], error: null };
  if (exErr) {
    console.error(`existing applications read failed for ${u.user_id}`, exErr.message);
    return 0;
  }
  const taken = new Set((existing ?? []).map((a) => a.job_id as string));
  const pick = (candidates ?? []).filter((m) => {
    if (taken.has(m.job_id as string)) return false;
    const j = m.jobs as unknown as (Record<string, unknown> & { closed_at: string | null }) | null;
    if (!j || j.closed_at) return false;
    // Only forms the worker can fill. SmartRecruiters and Workable roles stay
    // in the feed for the user to apply to themselves.
    if (!AUTO_APPLY_PROVIDERS.has(String(j.provider))) return false;
    const job = toScorable([j])[0]!;
    if (!passesFilters(job, criteria)) return false;
    // Enough in common with the resume to send without the user looking first.
    // Matches scored before evidence was stored count as having none.
    const evidence = Number((m.breakdown as { evidence?: unknown } | null)?.evidence ?? 0) || 0;
    return autoEvidence(evidence, titles.fit(job.title));
  }).slice(0, room);
  if (!pick.length) return 0;

  const { data: rows, error } = await supabase
    .from('applications')
    .upsert(
      pick.map((m) => ({ user_id: u.user_id, job_id: m.job_id, match_id: m.id, resume_id: resumeId, status: 'queued' as const })),
      { onConflict: 'user_id,job_id', ignoreDuplicates: true }
    )
    .select('id, match_id');
  if (error) {
    console.error(`enqueue failed for ${u.user_id}`, error.message);
    return 0;
  }
  // Only matches that really got a new application move to queued; an ignored
  // duplicate (already applied) keeps its status.
  const inserted = (rows ?? []).map((r) => r.match_id as string).filter(Boolean);
  if (inserted.length) await supabase.from('matches').update({ status: 'queued' }).in('id', inserted);
  return rows?.length ?? 0;
}

/**
 * Score one user right now. Used after setup and after edits, so matches
 * appear in seconds instead of at the next scheduled run.
 *
 * Two steps: list recent openings without their descriptions, drop the ones in
 * the wrong country or level, then read descriptions only for what is left.
 */
export async function scoreUserNow(supabase: SupabaseClient, userId: string): Promise<UserRunResult> {
  const { data: u } = await supabase.from('user_preferences').select(PREF_COLUMNS).eq('user_id', userId).maybeSingle<PrefRow>();
  if (!u) return { matches: 0, queued: 0 };
  const { data: resume } = await supabase.from('resumes').select('parsed_text').eq('user_id', userId).eq('is_default', true).maybeSingle();
  if (!resume?.parsed_text) return { matches: 0, queued: 0 };

  const policy = levelPolicy(u.levels, resume.parsed_text as string);
  const criteria = { ...criteriaOf(u), hideSenior: policy.hideSenior };
  const since = new Date(Date.now() - (u.max_job_age_days || 30) * 86_400_000).toISOString();

  const PAGE = 1000;
  const MAX_LISTED = 12_000;
  const MAX_READ = 1500;
  const ids: string[] = [];
  for (let from = 0; from < MAX_LISTED && ids.length < MAX_READ; from += PAGE) {
    const { data, error } = await supabase
      .from('jobs')
      .select('id, title, location, is_remote, posted_at, companies(name)')
      .is('closed_at', null)
      .gte('posted_at', since)
      .order('posted_at', { ascending: false }).order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`job list failed: ${error.message}`);
    for (const j of toScorable(data ?? [])) if (passesFilters(j, criteria)) ids.push(j.id);
    if (!data || data.length < PAGE) break;
  }

  const rows: Array<Record<string, unknown>> = [];
  const chunks: string[][] = [];
  for (let k = 0; k < Math.min(ids.length, MAX_READ); k += 150) chunks.push(ids.slice(k, k + 150));
  for (let k = 0; k < chunks.length; k += 4) {
    const parts = await Promise.all(chunks.slice(k, k + 4).map((c) => supabase.from('jobs').select(JOB_COLUMNS).in('id', c)));
    for (const { data, error } of parts) {
      if (error) throw new Error(`job pull failed: ${error.message}`);
      rows.push(...(data ?? []));
    }
  }
  return scoreAndStore(supabase, u, toScorable(rows));
}

/** scoreUserNow with a time limit and no throw, for use inside request handlers. */
export async function scoreUserSoon(supabase: SupabaseClient, userId: string, ms = 20_000): Promise<UserRunResult | null> {
  try {
    return await Promise.race([
      scoreUserNow(supabase, userId),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
    ]);
  } catch (err) {
    console.error('instant scoring failed', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * A new resume changes every score. Matches the user has not acted on (not
 * saved, passed, queued or applied) are cleared and scored again against the
 * new text; anything they acted on is left alone.
 */
export async function rescoreAfterResumeChange(supabase: SupabaseClient, userId: string) {
  try {
    const { error } = await supabase
      .from('matches')
      .delete()
      .eq('user_id', userId)
      .eq('saved', false)
      .in('status', ['new', 'skipped', 'held']);
    // Old scores left in place would block rescoring against the new resume.
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error('clearing old matches failed', err instanceof Error ? err.message : err);
  }
  return scoreUserSoon(supabase, userId);
}

export interface AutoApplyStats {
  autoApply: boolean;
  minScore: number;
  /** Open, unapplied matches on forms the worker can fill, at or above the bar. */
  ready: number;
  /** The same, if the bar were 10 or 20 points lower. */
  at10Lower: number;
  at20Lower: number;
  /** Good matches on sites the worker cannot fill (apply yourself). */
  manualOnly: number;
  queued: number;
}

/** Why auto apply has, or has not, got work to do for one user. */
export async function autoApplyStats(supabase: SupabaseClient, userId: string): Promise<AutoApplyStats> {
  const { data: u } = await supabase.from('user_preferences').select('min_match_score, auto_apply, titles').eq('user_id', userId).maybeSingle();
  const min = u?.min_match_score ?? 80;
  const [{ data: rows }, { count: queued }] = await Promise.all([
    supabase.from('matches').select('score, breakdown, jobs!inner(title, provider, closed_at)')
      .eq('user_id', userId).in('status', ['new', 'skipped']).gte('score', Math.max(0, min - 20))
      .is('jobs.closed_at', null).limit(3000),
    supabase.from('applications').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('status', ['queued', 'running']),
  ]);
  const titles = titleMatcher((u?.titles as string[] | null) ?? []);
  let ready = 0, at10Lower = 0, at20Lower = 0, manualOnly = 0;
  for (const r of rows ?? []) {
    const { provider, title } = r.jobs as unknown as { provider: string; title: string };
    const s = r.score as number;
    // Too little in common to send unseen, so not "ready" (see queueEligible).
    const evidence = Number((r.breakdown as { evidence?: unknown } | null)?.evidence ?? 0) || 0;
    if (!autoEvidence(evidence, titles.fit(title))) continue;
    if (!AUTO_APPLY_PROVIDERS.has(provider)) { if (s >= min) manualOnly++; continue; }
    if (s >= min) ready++;
    if (s >= min - 10) at10Lower++;
    at20Lower++;
  }
  return { autoApply: !!u?.auto_apply, minScore: min, ready, at10Lower, at20Lower, manualOnly, queued: queued ?? 0 };
}

/** Queue this user's eligible matches now, instead of waiting for the next scoring run. */
export async function queueNow(supabase: SupabaseClient, userId: string): Promise<{ queued: number; reason?: string }> {
  const { data: u } = await supabase.from('user_preferences').select(PREF_COLUMNS).eq('user_id', userId).maybeSingle<PrefRow>();
  if (!u) return { queued: 0, reason: 'Finish setup first.' };
  if (!u.auto_apply) return { queued: 0, reason: 'Turn on auto apply first.' };
  const { data: resume } = await supabase.from('resumes').select('id').eq('user_id', userId).eq('is_default', true).maybeSingle();
  if (!resume) return { queued: 0, reason: 'Add your resume first.' };
  return { queued: await queueEligible(supabase, u, resume.id as string) };
}
