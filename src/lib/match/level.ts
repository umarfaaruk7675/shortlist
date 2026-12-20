/**
 * Who a user is in hiring terms, and which roles to show them. Most people on
 * Shortliz are students and freshers: a Lead role asking for five years is
 * noise for them, not a stretch goal, so it is hidden rather than scored low.
 */
import { estimateYears } from './keywords';

export type Band = 'fresher' | 'early' | 'experienced';

export interface LevelPolicy {
  band: Band;
  /** Hide postings that ask for more years than this. Null = no limit. */
  maxYearsAsked: number | null;
  /** Hide Lead / Senior / Staff / Principal titles. */
  hideSenior: boolean;
  /** Where the band came from, for the UI. */
  source: 'preference' | 'resume' | 'default';
}

/** Words in a title that mean the role is above entry level. Kept in step with titleLevel(). */
export const SENIOR_TITLE_PATTERN = '(^|[^a-z])(senior|sr|lead|staff|principal|head|director|manager|architect|vp|chief|founding)([^a-z]|$)';

/**
 * Levels the user chose win. Without a choice, the resume decides: under one
 * year of work (internships count half) is a fresher, under three is early
 * career. No resume and no choice shows everything.
 */
export function levelPolicy(levels: string[] | null | undefined, resumeText: string | null | undefined): LevelPolicy {
  const chosen = (levels ?? []).filter(Boolean);
  if (chosen.length) {
    if (chosen.includes('experienced')) return { band: 'experienced', maxYearsAsked: null, hideSenior: false, source: 'preference' };
    if (chosen.includes('mid')) return { band: 'early', maxYearsAsked: 4, hideSenior: true, source: 'preference' };
    return { band: 'fresher', maxYearsAsked: 2, hideSenior: true, source: 'preference' };
  }
  const years = resumeText ? estimateYears(resumeText) : null;
  if (years == null) return { band: 'experienced', maxYearsAsked: null, hideSenior: false, source: 'default' };
  if (years < 1) return { band: 'fresher', maxYearsAsked: 2, hideSenior: true, source: 'resume' };
  if (years < 3) return { band: 'early', maxYearsAsked: Math.ceil(years) + 2, hideSenior: true, source: 'resume' };
  return { band: 'experienced', maxYearsAsked: null, hideSenior: false, source: 'resume' };
}
