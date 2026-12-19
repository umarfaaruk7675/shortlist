/**
 * Score jobs for users and store the results. Shared by the daily cron (every
 * user, one shared job pull) and by the instant run that follows a user
 * finishing setup or changing their resume or filters (one user, a narrow
 * job pull), so both write matches and queue applications the same way.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { scoreBatch, type ScorableJob, type UserCriteria } from './pipeline';
import { jobFitsCountries } from '../geo';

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
}

export const PREF_COLUMNS =
  'user_id, titles, regions, remote_only, min_match_score, daily_cap, auto_apply, max_job_age_days, excluded_companies';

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
    .select('id, parsed_text, label')
    .eq('user_id', u.user_id)
    .eq('is_default', true)
    .maybeSingle();
  if (!resume?.parsed_text) return { matches: 0, queued: 0 };

  // Skip anything already scored for this user; re-scoring is wasted work and
  // would churn statuses the user has already acted on.
  const { data: seen } = await supabase.from('matches').select('job_id').eq('user_id', u.user_id);
  const seenIds = new Set((seen ?? []).map((m) => m.job_id as string));
  const fresh = jobs.filter((j) => !seenIds.has(j.id));
  const scored = fresh.length ? scoreBatch(fresh, resume.parsed_text, resume.label ?? '', criteriaOf(u)).slice(0, 200) : [];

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
async function queueEligible(supabase: SupabaseClient, u: PrefRow, resumeId: string): Promise<number> {
  const since = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
  const { count: today } = await supabase
    .from('applications')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', u.user_id)
    .gte('queued_at', since);
  const room = Math.max(0, (u.daily_cap ?? 20) - (today ?? 0));
  if (!room) return 0;

  const { data: candidates } = await supabase
    .from('matches')
    .select('id, job_id, score, jobs(location, is_remote, posted_at, closed_at)')
    .eq('user_id', u.user_id)
    .eq('status', 'new')
    .gte('score', u.min_match_score ?? 80)
    .order('score', { ascending: false })
    .limit(200);

  const maxAge = (u.max_job_age_days ?? 7) * 86_400_000;
  const regions = u.regions ?? [];
  const pick = (candidates ?? []).filter((m) => {
    const j = m.jobs as unknown as { location: string | null; is_remote: boolean; posted_at: string | null; closed_at: string | null } | null;
    if (!j || j.closed_at) return false;
    if (u.remote_only && !j.is_remote) return false;
    if (j.posted_at && Date.now() - new Date(j.posted_at).getTime() > maxAge) return false;
    return jobFitsCountries(j.location, j.is_remote, regions);
  }).slice(0, room);
  if (!pick.length) return 0;

  const { data: rows, error } = await supabase
    .from('applications')
    .upsert(
      pick.map((m) => ({ user_id: u.user_id, job_id: m.job_id, match_id: m.id, resume_id: resumeId, status: 'queued' as const })),
      { onConflict: 'user_id,job_id', ignoreDuplicates: true }
    )
    .select('id');
  if (error) {
    console.error(`enqueue failed for ${u.user_id}`, error.message);
    return 0;
  }
  await supabase.from('matches').update({ status: 'queued' }).in('id', pick.map((m) => m.id));
  return rows?.length ?? 0;
}

/** PostgREST or() splits on commas and parentheses; keep titles safe inside it. */
function safeTerm(s: string) {
  return s.replace(/[%_,()"\\]/g, ' ').trim();
}

/**
 * Score one user right now, against a job pull narrowed in SQL to their
 * titles and posting window. Used after setup and after edits, so matches
 * appear in seconds instead of at the next daily run.
 */
export async function scoreUserNow(supabase: SupabaseClient, userId: string): Promise<UserRunResult> {
  const { data: u } = await supabase.from('user_preferences').select(PREF_COLUMNS).eq('user_id', userId).maybeSingle<PrefRow>();
  if (!u) return { matches: 0, queued: 0 };

  const titles = (u.titles ?? []).map(safeTerm).filter(Boolean);
  if (!titles.length) return scoreAndStore(supabase, u, []);

  const days = u.max_job_age_days ?? 7;
  const { data, error } = await supabase
    .from('jobs')
    .select(JOB_COLUMNS)
    .is('closed_at', null)
    .gte('posted_at', new Date(Date.now() - days * 86_400_000).toISOString())
    .or(titles.map((t) => `title.ilike.%${t}%`).join(','))
    .order('posted_at', { ascending: false, nullsFirst: false })
    .limit(1500);
  if (error) throw new Error(`job pull failed: ${error.message}`);

  return scoreAndStore(supabase, u, toScorable(data ?? []));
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
    await supabase
      .from('matches')
      .delete()
      .eq('user_id', userId)
      .eq('saved', false)
      .in('status', ['new', 'skipped', 'held']);
  } catch (err) {
    console.error('clearing old matches failed', err instanceof Error ? err.message : err);
  }
  return scoreUserSoon(supabase, userId);
}
