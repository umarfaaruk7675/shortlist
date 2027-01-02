/**
 * Education as application forms ask for it: school, degree, field of study,
 * start and end dates. Read from the resume, matched to whatever wording the
 * form's own dropdowns use.
 */

import { listedLevel, type Level } from './degrees';

export interface EducationFacts {
  school: string;
  level: Level | null;
  /** The degree as written on the resume. */
  degree: string;
  discipline: string;
  startMonth: number | null; startYear: number | null;
  endMonth: number | null; endYear: number | null;
  score: string;
}

const RANK: Level[] = ['school', 'associate', 'bachelor', 'master', 'mba', 'phd'];

export function levelOf(degree: string): Level | null {
  const known = listedLevel(degree);
  if (known !== undefined) return known;
  const d = degree.toLowerCase().replace(/\./g, '');
  if (/\b(phd|doctor(ate)?|dphil)\b/.test(d)) return 'phd';
  if (/\b(mba|pgdm)\b|master of business administration/.test(d)) return 'mba';
  if (/\b(master'?s?|m ?tech|msc|m sc|ma|me|ms|mca|mcom|m com|m ?arch|m ?des|mfa|m ?pharm(acy)?|m ?ed|llm|msw|mph|post ?graduat\w*|pg)\b/.test(d)) return 'master';
  if (/\b(bachelor'?s?|b ?tech|bsc|b sc|ba|be|bs|bca|bcom|b com|bba|bms|b ?arch|b ?des|bfa|b ?pharm(acy)?|b ?ed|llb|mbbs|bds|bams|bhms|bpt|bsw|bhm|b ?voc|undergraduate|graduation)\b/.test(d)) return 'bachelor';
  if (/\b(diploma|polytechnic|iti|associate'?s?)\b/.test(d)) return 'associate';
  if (/\b(intermediate|hsc|ssc|10\+2|12th|10th|high school|higher secondary|secondary|class (x|xii|10|12))\b/.test(d)) return 'school';
  return null;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const monthName = (m: number) => MONTHS[m - 1]!.replace(/^./, (c) => c.toUpperCase());

function when(s: string): { month: number | null; year: number | null } {
  const year = /\b((?:19|20)\d{2})\b/.exec(s);
  const word = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}`, 'i').test(s));
  const num = /\b(0?[1-9]|1[0-2])[/.-](?:19|20)\d{2}\b/.exec(s);
  return { month: word >= 0 ? word + 1 : num ? Number(num[1]) : null, year: year ? Number(year[1]) : null };
}

function disciplineOf(degree: string): string {
  const m = /\b(?:in|of)\s+((?!science\b|arts\b|technology\b|engineering\b|commerce\b|business administration\b|computer applications\b)[^,(|]+)/i.exec(degree)
    ?? /(?:science|arts|technology|engineering|commerce)\s*(?:in|,|-|–|\()\s*([^,()|]+)/i.exec(degree)
    ?? /[(,–-]\s*([A-Za-z][^,()|]{2,})\)?\s*$/.exec(degree);
  const v = (m?.[1] ?? '').trim();
  const short: Record<string, string> = { cse: 'Computer Science', cs: 'Computer Science', it: 'Information Technology', ece: 'Electronics', eee: 'Electrical Engineering', ai: 'Artificial Intelligence', 'ai & ml': 'Artificial Intelligence' };
  return short[v.toLowerCase()] ?? v;
}

/** The highest qualification on the resume, or null when none is readable. */
export function educationFacts(rows: Array<{ degree?: string; school?: string; start?: string; end?: string; score?: string }>): EducationFacts | null {
  const list = rows.filter((r) => r.degree?.trim() || r.school?.trim()).map((r) => ({ r, level: levelOf(r.degree ?? '') }));
  if (!list.length) return null;
  const rank = (l: Level | null) => (l ? RANK.indexOf(l) : -1);
  const { r, level } = list.reduce((a, b) => (rank(b.level) > rank(a.level) ? b : a));
  const s = when(r.start ?? ''), e = when(r.end ?? '');
  return {
    school: (r.school ?? '').trim(), level, degree: (r.degree ?? '').trim(), discipline: disciplineOf(r.degree ?? ''),
    startMonth: s.month, startYear: s.year, endMonth: e.month, endYear: e.year, score: (r.score ?? '').trim(),
  };
}

const LEVEL_OPTIONS: Record<Level, RegExp[]> = {
  phd: [/ph\.?\s?d|doctor of philosophy/i, /doctorate|doctoral/i],
  mba: [/m\.?b\.?a|master of business/i, /master/i],
  master: [/^master'?s?( degree)?$/i, /master'?s?( degree)?\b(?!.*business)/i, /post.?graduate/i],
  bachelor: [/^bachelor'?s?( degree)?$/i, /bachelor/i, /^under.?graduate|^graduate degree$/i],
  associate: [/associate|diploma/i],
  school: [/high school|secondary/i],
};

export function pickDegree(options: string[], e: EducationFacts): string | null {
  const own = e.degree.toLowerCase().replace(/[^a-z]+/g, '');
  const same = options.find((o) => o.toLowerCase().replace(/[^a-z]+/g, '') === own);
  if (same) return same;
  if (!e.level) return null;
  for (const re of LEVEL_OPTIONS[e.level]) {
    const hits = options.filter((o) => re.test(o));
    if (hits.length) return hits[0]!;
  }
  return null;
}

const STOP = new Set(['of', 'the', 'and', 'in', 'for', 'a', 'at', 'college', 'university', 'institute', 'school', 'engineering', 'technology', 'science', 'sciences', 'studies']);
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);

/**
 * The option that names the same thing, or null. Every distinctive word of the
 * shorter name must appear in the other: "Osmania" matches "Osmania
 * University", but two different "Institute of Technology" entries do not.
 */
export function pickNamed(options: string[], wanted: string): string | null {
  const w = words(wanted);
  if (!w.length) return null;
  const exact = options.find((o) => words(o).join(' ') === w.join(' '));
  if (exact) return exact;
  const key = (list: string[]) => { const k = list.filter((x) => !STOP.has(x)); return k.length ? k : list; };
  let best: { o: string; score: number } | null = null;
  for (const o of options) {
    const ow = words(o);
    if (!ow.length) continue;
    const a = key(w), b = key(ow);
    const shared = a.filter((x) => b.includes(x)).length;
    if (shared < Math.min(a.length, b.length)) continue;
    const all = new Set([...w, ...ow]).size;
    const score = w.filter((x) => ow.includes(x)).length / all;
    if (score >= 0.4 && (!best || score > best.score)) best = { o, score };
  }
  return best?.o ?? null;
}
