/**
 * Scoring pipeline: take a user's resume and a batch of jobs, produce matches.
 *
 * Deliberately deterministic and LLM-free. Scoring every job for every user
 * through a model would be slow and expensive, and worse, it would not be
 * reproducible — a user asking "why 73?" deserves the same answer twice.
 * The model is used later, for one job at a time, only to re-word a resume.
 */

import { analyzeJd, inventoryResume, computeCoverage, estimateYears, titleLevel, type Coverage, type JdAnalysis, type ResumeSkill } from './keywords';
import { relevanceOf, titleMatcher, type TitleMatcher } from './relevance';
import { describeGaps } from '../tailor';
import { jobFitsCountries } from '../geo';

export interface ScorableJob {
  id: string;
  title: string;
  descriptionText: string | null;
  location: string | null;
  isRemote: boolean;
  companyName: string;
  postedAt: string | null;
}

export interface UserCriteria {
  titles: string[];
  regions: string[];
  remoteOnly: boolean;
  minMatchScore: number;
  maxJobAgeDays: number;
  excludedCompanies: string[];
  /** Levels the user wants (internship, entry, mid, experienced). Empty = any. */
  levels?: string[];
  /** Hide postings asking for more years than this (see levelPolicy). */
  maxYearsAsked?: number | null;
  /** Hide Lead / Senior / Staff titles. */
  hideSenior?: boolean;
}

export interface ScoredMatch {
  jobId: string;
  score: number;
  coverage: Coverage;
  gaps: string[];
  /** Distinctive skills the posting and the resume share. */
  evidence: number;
  /** true when the score clears the bar AND nothing blocks an honest apply. */
  autoApplyEligible: boolean;
}

/** Cheap filters first, so we never parse a JD we were going to discard. */
export function passesFilters(job: ScorableJob, c: UserCriteria): boolean {
  if (c.excludedCompanies.some((x) => x.toLowerCase() === job.companyName.toLowerCase())) return false;
  if (c.remoteOnly && !job.isRemote) return false;

  if (c.maxJobAgeDays > 0 && job.postedAt) {
    const ageDays = (Date.now() - new Date(job.postedAt).getTime()) / 86_400_000;
    if (Number.isFinite(ageDays) && ageDays > c.maxJobAgeDays) return false;
  }

  // A level the user did not ask for is not shown. Titles that say nothing
  // about level always pass.
  if (c.hideSenior && titleLevel(job.title) === 'senior') return false;
  if (c.levels?.length) {
    const level = titleLevel(job.title);
    if (level === 'senior' && !c.levels.includes('experienced')) return false;
    if (level === 'internship' && !c.levels.includes('internship')) return false;
  }
  // Job titles are not a filter: the description and the resume decide what is
  // relevant (see relevance.ts), and wanted titles only raise the score.

  // In one of the user's countries, or remote and actually open to them.
  // "Remote - US" is not open to someone in India; see lib/geo.
  if (!jobFitsCountries(job.location, job.isRemote, c.regions)) return false;

  return true;
}

/** What the resume says, worked out once per run instead of once per job. */
interface Candidate {
  inventory: Map<string, ResumeSkill>;
  years: number | null;
  titles: TitleMatcher;
}

export function readCandidate(resumeText: string, resumeTitle: string, criteria: Pick<UserCriteria, 'titles'>): Candidate {
  const wanted = criteria.titles.length ? criteria.titles : resumeTitle.split(/\s*[/|,]\s*/).filter(Boolean);
  return { inventory: inventoryResume(resumeText), years: estimateYears(resumeText), titles: titleMatcher(wanted) };
}

/** What the candidate is: the builder headline, else the titles they asked for. Never the storage label ("Default"). */
export function candidateTitle(parsed: unknown, titles: string[] | null | undefined): string {
  return ((parsed as { builder?: { headline?: string } } | null)?.builder?.headline ?? '').trim() || (titles ?? []).join(' / ');
}

/** The one place a job is scored: the lists and the Apply popup both use it, so they always agree. */
export function coverageFor(jd: JdAnalysis, who: Candidate, jobTitle: string, resumeTitle: string): Coverage {
  return computeCoverage(jd, who.inventory, { resumeTitleText: resumeTitle, candidateYears: who.years, jobTitle, titleFit: who.titles.fit(jobTitle) });
}

// The daily run scores the same jobs for every user; read each posting once.
const JD_CACHE = new WeakMap<ScorableJob, JdAnalysis>();
function readJd(job: ScorableJob): JdAnalysis {
  let jd = JD_CACHE.get(job);
  if (!jd) { jd = analyzeJd(job.descriptionText!, job.title); JD_CACHE.set(job, jd); }
  return jd;
}

export function scoreJob(
  job: ScorableJob,
  resumeText: string,
  resumeTitle: string,
  criteria: UserCriteria,
  who: Candidate = readCandidate(resumeText, resumeTitle, criteria)
): ScoredMatch | null {
  if (!job.descriptionText || job.descriptionText.length < 80) return null;

  if (who.titles.isGig(job.title)) return null;
  const jd = readJd(job);
  // Out of reach for this user's level: no match at all, rather than a low score.
  if (criteria.maxYearsAsked != null && jd.yearsRequired != null && jd.yearsRequired > criteria.maxYearsAsked) return null;
  // Not this person's kind of work: no match, whatever the score would say.
  const titleFit = who.titles.fit(job.title);
  const rel = relevanceOf(jd, who.inventory, titleFit, who.titles.literal(job.title));
  if (!rel.relevant) return null;
  const coverage = coverageFor(jd, who, job.title, resumeTitle);
  const gaps = describeGaps(coverage, jd);

  // Three independent reasons to stop short of auto-applying. Any one is
  // enough: a high score does not excuse an unmet hard requirement, and a
  // disqualifier the user cannot satisfy makes the application a waste of
  // their daily cap and the employer's time.
  const scoreOk = coverage.score >= criteria.minMatchScore;
  const noHardGaps = coverage.missingMust.length === 0;
  const noDisqualifiers = jd.disqualifiers.length === 0;

  return {
    jobId: job.id,
    score: coverage.score,
    coverage,
    gaps,
    evidence: rel.evidence,
    autoApplyEligible: rel.autoOk && scoreOk && noHardGaps && noDisqualifiers,
  };
}

export function scoreBatch(
  jobs: ScorableJob[],
  resumeText: string,
  resumeTitle: string,
  criteria: UserCriteria
): ScoredMatch[] {
  const out: ScoredMatch[] = [];
  const who = readCandidate(resumeText, resumeTitle, criteria);
  for (const job of jobs) {
    if (!passesFilters(job, criteria)) continue;
    try {
      const m = scoreJob(job, resumeText, resumeTitle, criteria, who);
      if (m) out.push(m);
    } catch (err) {
      // One malformed posting must not abort a run covering thousands.
      console.error(`scoring failed for job ${job.id}`, err);
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
