/**
 * Is this job the candidate's kind of work? Decided by what the job
 * description asks for and what the resume shows, not by the job title alone.
 *
 * Titles the user typed still help: they lift a score and let a job through on
 * thinner evidence. They no longer shut out a job whose description fits.
 */
import { IMPLIED_BY } from './taxonomy';
import type { JdAnalysis, ResumeSkill } from './keywords';
import { rolePlan, GIG_TITLE_REGEX } from './roles';

/** Found in almost any office or tech posting, so they say nothing about fit. */
const GENERIC_SKILLS = new Set([
  'git', 'jira', 'confluence', 'agile', 'code review', 'rest api', 'tdd', 'gdpr', 'feature flags',
]);

/** Skills in common needed when the title is not one the user asked for. */
export const MIN_EVIDENCE = 2;
/** And before anything is sent on the user's behalf for such a job. */
export const MIN_EVIDENCE_AUTO = 3;
/** Share of the posting's skills the resume must show. */
const MIN_SHARE = 1 / 3;

export type TitleFit = 'wanted' | 'near' | 'other';

export interface TitleMatcher {
  fit(title: string): TitleFit;
  /** The title contains, word for word, something the user typed. */
  literal(title: string): boolean;
  /** Piece-work postings (rating, annotation) the user did not ask for. */
  isGig(title: string): boolean;
}

export function titleMatcher(wanted: string[]): TitleMatcher {
  const plan = rolePlan(wanted);
  const exact = plan ? new RegExp(plan.exact, 'i') : null;
  const wide = plan ? new RegExp(plan.wide, 'i') : null;
  const gig = plan ? (plan.exclude ? new RegExp(plan.exclude, 'i') : null) : new RegExp(GIG_TITLE_REGEX, 'i');
  return {
    fit: (t) => (exact?.test(t) ? 'wanted' : wide?.test(t) ? 'near' : 'other'),
    literal: (t) => wanted.some((w) => w.trim().length > 1 && t.toLowerCase().includes(w.trim().toLowerCase())),
    isGig: (t) => gig?.test(t) ?? false,
  };
}

export interface Relevance {
  relevant: boolean;
  /** Distinctive skills the posting asks for and the resume shows. */
  evidence: number;
  /** Enough in common to apply without the user looking first. */
  autoOk: boolean;
}

export function relevanceOf(jd: JdAnalysis, inventory: Map<string, ResumeSkill>, title: TitleFit, literalTitle = false): Relevance {
  const asked = [...jd.mustHave, ...jd.niceToHave].filter((k) => !GENERIC_SKILLS.has(k.canonical));
  const evidence = asked.filter(
    (k) => inventory.has(k.canonical) || (IMPLIED_BY[k.canonical] ?? []).some((s) => inventory.has(s))
  ).length;
  const share = asked.length ? evidence / asked.length : 0;
  // A wanted title is shown on one skill in common. When the posting names no
  // skill we recognise (many non-tech roles) only the user's own words count.
  const relevant = title === 'wanted'
    ? evidence >= 1 || (asked.length === 0 && literalTitle)
    : evidence >= MIN_EVIDENCE && share >= MIN_SHARE;
  return { relevant, evidence, autoOk: relevant && autoEvidence(evidence, title) };
}

/** The bar for sending an application, also checked again when queueing. */
export function autoEvidence(evidence: number, title: TitleFit): boolean {
  return title === 'wanted' ? evidence >= MIN_EVIDENCE : evidence >= MIN_EVIDENCE_AUTO;
}
