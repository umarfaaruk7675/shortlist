/**
 * Scoring pipeline: take a user's resume and a batch of jobs, produce matches.
 *
 * Deliberately deterministic and LLM-free. Scoring every job for every user
 * through a model would be slow and expensive, and worse, it would not be
 * reproducible — a user asking "why 73?" deserves the same answer twice.
 * The model is used later, for one job at a time, only to re-word a resume.
 */

import { analyzeJd, inventoryResume, computeCoverage, estimateYears, titleLevel, type Coverage } from './keywords';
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
  if (c.titles.length) {
    const t = job.title.toLowerCase();
    if (!c.titles.some((want) => t.includes(want.toLowerCase()))) return false;
  }

  // In one of the user's countries, or remote and actually open to them.
  // "Remote - US" is not open to someone in India; see lib/geo.
  if (!jobFitsCountries(job.location, job.isRemote, c.regions)) return false;

  return true;
}

export function scoreJob(
  job: ScorableJob,
  resumeText: string,
  resumeTitle: string,
  criteria: UserCriteria
): ScoredMatch | null {
  if (!job.descriptionText || job.descriptionText.length < 80) return null;

  const jd = analyzeJd(job.descriptionText, job.title);
  // Out of reach for this user's level: no match at all, rather than a low score.
  if (criteria.maxYearsAsked != null && jd.yearsRequired != null && jd.yearsRequired > criteria.maxYearsAsked) return null;
  const inventory = inventoryResume(resumeText);
  const coverage = computeCoverage(jd, inventory, {
    resumeTitleText: resumeTitle,
    candidateYears: estimateYears(resumeText),
    jobTitle: job.title,
  });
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
    autoApplyEligible: scoreOk && noHardGaps && noDisqualifiers,
  };
}

export function scoreBatch(
  jobs: ScorableJob[],
  resumeText: string,
  resumeTitle: string,
  criteria: UserCriteria
): ScoredMatch[] {
  const out: ScoredMatch[] = [];
  for (const job of jobs) {
    if (!passesFilters(job, criteria)) continue;
    try {
      const m = scoreJob(job, resumeText, resumeTitle, criteria);
      if (m) out.push(m);
    } catch (err) {
      // One malformed posting must not abort a run covering thousands.
      console.error(`scoring failed for job ${job.id}`, err);
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
