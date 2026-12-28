/** One country someone would work in, as they described it. */
export interface WorkCountryAnswer {
  country: string;
  authorized: boolean | null;
  needsSponsorship: boolean | null;
  basis?: string;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Citizens and permanent residents need neither permission nor a sponsor. */
export function isSettled(c: { country: string; basis?: string }, citizenship: string[]): boolean {
  return citizenship.some((x) => same(x, c.country)) || c.basis === 'Citizen' || c.basis === 'Permanent resident';
}

/**
 * The answers a form should get. People tick "needs sponsorship" for the
 * country they are a citizen of, and employers reject on that answer, so what
 * their status settles is taken from the status. Where the two contradict
 * each other and neither is certain, the answer is left open and asked.
 */
export function resolveWork<T extends WorkCountryAnswer>(c: T, citizenship: string[]): T {
  if (isSettled(c, citizenship)) return { ...c, authorized: true, needsSponsorship: false };
  if (c.basis === 'Not authorised yet' && c.authorized === true) return { ...c, authorized: null, needsSponsorship: null };
  return c;
}
