/**
 * Whether a scored match suits the user's experience, for feeds. Students and
 * freshers make up most users, so a role that asks for years they do not have
 * is hidden rather than shown with a low score.
 *
 * Entry mode applies when the user picked only internship / entry levels, or
 * picked no level and their resume shows under a year of work.
 */
export function entryMode(levels: string[] | null | undefined, candidateYears: number | null | undefined): boolean {
  const l = levels ?? [];
  if (l.length) return !l.some((x) => x === 'mid' || x === 'experienced');
  return candidateYears != null && candidateYears < 1;
}

export function fitsExperience(
  breakdown: Record<string, unknown> | null | undefined,
  levels: string[] | null | undefined
): boolean {
  const b = breakdown ?? {};
  const years = typeof b.candidateYears === 'number' ? b.candidateYears : null;
  if (!entryMode(levels, years)) return true;
  const required = typeof b.yearsRequired === 'number' ? b.yearsRequired : null;
  if (required != null && (years ?? 0) + 1.5 < required) return false;
  const caps = Array.isArray(b.caps) ? (b.caps as string[]) : [];
  return !caps.some((c) => /senior or lead/.test(c));
}

/** PostgREST filter value that matches senior titles, for "not" queries. */
export const SENIOR_TITLE_PATTERN =
  '(^|[^a-z])(senior|sr|lead|staff|principal|head|director|manager|architect|vp|chief)([^a-z]|$)';
