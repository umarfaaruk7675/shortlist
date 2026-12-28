/**
 * JD parsing and keyword coverage.
 *
 * The product promise is "an ATS-friendly resume with the right keywords for
 * this job". That breaks into three honest steps:
 *
 *   1. Read the JD and work out what it actually demands, separating hard
 *      requirements from nice-to-haves. Weighting matters: a keyword in the
 *      requirements block is worth more than the same word in the boilerplate
 *      about company culture.
 *   2. Read the resume and build an inventory of what the candidate can
 *      genuinely claim, with evidence of where each claim comes from.
 *   3. Diff them. The overlap is what we are allowed to emphasise. The
 *      shortfall is a gap we surface to the user — never something we write
 *      into the resume.
 *
 * Step 3 is the line that keeps this tool honest: tailoring re-words and
 * re-orders real experience so an ATS can see it. It never invents a skill.
 */

import { VARIANT_INDEX, CANONICAL_INDEX, IMPLIED_BY, type SkillEntry } from './taxonomy';

export interface Keyword {
  canonical: string;
  /** Exactly how the job description spelled it — what we echo back. */
  surface: string;
  family: SkillEntry['family'];
  required: boolean;
  /** 1–3. Driven by which section it appeared in and how often. */
  weight: number;
  occurrences: number;
}

export interface JdAnalysis {
  mustHave: Keyword[];
  niceToHave: Keyword[];
  /**
   * Canonical skills the JD offered as alternatives ("REST Assured or Postman").
   * Satisfying any one member satisfies all of them. Without this, a candidate
   * who has Postman is reported as missing REST Assured, which is simply wrong
   * and would hold back an application that should go out.
   */
  alternativeGroups: string[][];
  yearsRequired: number | null;
  /** Conditions that can make an application pointless or dishonest. */
  disqualifiers: string[];
  titleTokens: string[];
}

export interface ResumeSkill {
  canonical: string;
  surface: string;
  family: SkillEntry['family'];
  /** The line(s) of the resume that back this claim. */
  evidence: string[];
}

export interface Coverage {
  score: number;
  covered: Keyword[];
  missingMust: Keyword[];
  missingNice: Keyword[];
  breakdown: {
    mustHaveCoverage: number;
    niceToHaveCoverage: number;
    titleAlignment: number;
    seniorityFit: number;
    /** Years the posting asks for (stated, or implied by a senior title). */
    yearsRequired?: number | null;
    /** Years of work the resume shows (internships at half). */
    candidateYears?: number | null;
    /** Why the score was held down, in plain words. */
    caps?: string[];
  };
}

// --------------------------------------------------------------------------
// text handling
// --------------------------------------------------------------------------

export function toPlainText(html: string): string {
  return html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    // List items keep a bullet so the job page can show them as a list.
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*(p|div|br|h[1-6]|tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&(apos|#39);/gi, "'")
    .replace(/&(rsquo|lsquo);/gi, '’')
    .replace(/&(rdquo|ldquo);/gi, '"')
    .replace(/&(ndash|mdash);/gi, '-')
    .replace(/&hellip;/gi, '...')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Lowercase, collapse punctuation that splits tokens, keep + and # (c#, c++). */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[^\p{L}\p{N}+#./\-\s]/gu, ' ')
    .replace(/\s+/g, ' ');
}

/** Count non-overlapping, word-bounded occurrences of a multi-word phrase. */
function countPhrase(haystack: string, phrase: string): number {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // \b misbehaves next to + # . so guard with explicit non-word-char lookarounds.
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'giu');
  return (haystack.match(re) ?? []).length;
}

// --------------------------------------------------------------------------
// section weighting
// --------------------------------------------------------------------------

const REQUIREMENT_CUES = [
  'requirement', 'required', 'qualification', 'what you.{0,6}ll need', 'must have',
  'must-have', 'minimum qualification', 'basic qualification', 'you have', 'we require',
  'skills and experience', 'what we.{0,6}re looking for',
  // Common European and startup wording for the same section.
  'your profile', 'who you are', 'about you', 'what you bring', 'you bring',
  'you should have', 'your skills', 'ideal candidate', 'candidate profile',
  'what it takes', 'key skills', 'your qualifications', 'what you.{0,6}ll bring',
];

const PREFERRED_CUES = [
  'preferred', 'nice to have', 'nice-to-have', 'bonus', 'plus', 'desirable',
  'good to have', 'advantageous', 'ideally', 'a plus',
];

const IGNORE_CUES = [
  'benefit', 'perks', 'what we offer', 'about us', 'our values', 'equal opportunity',
  'eeo', 'diversity', 'compensation', 'salary range', 'why join', 'what you.{0,6}ll get',
];

type Band = 'required' | 'preferred' | 'ignore' | 'body';

function matchesAny(line: string, cues: string[]): boolean {
  return cues.some((c) => new RegExp(c, 'i').test(line));
}

/**
 * A heading is a short label, not a sentence. This distinction matters more
 * than it looks: the bullet "Comfortable with CI/CD pipelines, ideally Jenkins"
 * contains a preferred-cue word ("ideally") but is plainly content, and reading
 * it as a heading silently demotes every requirement that follows it.
 */
export function isHeading(line: string): boolean {
  if (/^[-*\u2022\u00b7\u25cf]/.test(line)) return false; // bullets are content
  if (/[.,;]\s*$/.test(line)) return false;                 // sentences are content
  if (/:\s*$/.test(line)) return true;                      // "Requirements:" is a heading
  if (line.length > 60) return false;
  return line.split(/\s+/).length <= 8;
}

/**
 * Walk the JD line by line, tracking which band we are in. A heading flips the
 * band and it stays flipped until the next heading, which is how these
 * documents actually read.
 */
export function bandLines(jdText: string): Array<{ line: string; band: Band }> {
  const out: Array<{ line: string; band: Band }> = [];
  let band: Band = 'body';

  for (const raw of jdText.split('\n')) {
    const line = raw.trim();
    if (!line) continue;

    if (isHeading(line)) {
      if (matchesAny(line, IGNORE_CUES)) band = 'ignore';
      else if (matchesAny(line, PREFERRED_CUES)) band = 'preferred';
      else if (matchesAny(line, REQUIREMENT_CUES)) band = 'required';
    }

    out.push({ line, band });
  }
  return out;
}

// --------------------------------------------------------------------------
// JD analysis
// --------------------------------------------------------------------------

/**
 * First occurrence of `variant` that does not fall inside an already-claimed
 * span, or -1. Testing only the first occurrence dropped a skill whose first
 * hit sat inside a longer one ("java" in "JavaScript and Java").
 */
function firstFreeIndex(text: string, variant: string, consumed: Array<[number, number]>): number {
  let from = 0;
  for (;;) {
    const at = text.indexOf(variant, from);
    if (at < 0) return -1;
    if (!consumed.some(([st, en]) => at >= st && at < en)) return at;
    from = at + 1;
  }
}

/** Canonical skills mentioned in a span, in order of appearance. */
function canonicalsIn(normLine: string): string[] {
  const found: Array<{ canonical: string; at: number }> = [];
  const consumed: Array<[number, number]> = [];
  for (const { variant, canonical } of VARIANT_INDEX) {
    if (!countPhrase(normLine, variant)) continue;
    const at = firstFreeIndex(normLine, variant, consumed);
    if (at < 0) continue;
    consumed.push([at, at + variant.length]);
    if (!found.some((f) => f.canonical === canonical)) found.push({ canonical, at });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.canonical);
}

/**
 * Pull alternation out of one requirement line. "Experience with X, Y or Z"
 * means any of them will do; "X and Y" does not.
 */
function alternativesInLine(normLine: string): string[][] {
  if (!/\bor\b/.test(normLine)) return [];
  const segments = normLine.split(/\bor\b/);
  if (segments.length < 2) return [];

  const groups: string[][] = [];
  for (let i = 0; i < segments.length - 1; i++) {
    const left = canonicalsIn(segments[i]);
    const right = canonicalsIn(segments[i + 1]);
    if (!left.length || !right.length) continue;
    // The alternation binds the nearest terms either side of the "or".
    groups.push([left[left.length - 1], right[0]]);
  }

  // Merge chains: "A or B or C" arrives as [A,B] and [B,C].
  const merged: string[][] = [];
  for (const g of groups) {
    const hit = merged.find((m) => g.some((x) => m.includes(x)));
    if (hit) {
      for (const x of g) if (!hit.includes(x)) hit.push(x);
    } else {
      merged.push([...g]);
    }
  }
  return merged;
}

const DISQUALIFIER_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\b(no|without)\s+(visa\s+)?sponsorship\b|not\s+(able|willing)\s+to\s+sponsor|must\s+be\s+(legally\s+)?authorized\s+to\s+work/i, label: 'No visa sponsorship' },
  { re: /\b(security|government)\s+clearance\b|\btop\s+secret\b|\bts\/sci\b/i, label: 'Security clearance required' },
  { re: /\bmust\s+(be\s+)?(located|reside|live)\s+in\b|\bonsite\s+(only|required)\b|\b5\s*days?\s+(a\s+week\s+)?in\s+office\b/i, label: 'Location or onsite requirement' },
  { re: /\bbachelor'?s?\s+degree\s+(is\s+)?required\b|\bmaster'?s?\s+degree\s+required\b/i, label: 'Specific degree required' },
  { re: /\bmust\s+have\s+(a\s+)?(valid\s+)?(driver'?s?\s+licen[cs]e|work\s+permit)\b/i, label: 'Licence or permit required' },
];

export function extractYearsRequired(jdText: string): number | null {
  // "5+ years", "3-5 years", "minimum of 4 years"
  const re = /(\d{1,2})\s*(?:\+|plus)?\s*(?:-\s*\d{1,2}\s*)?years?\b/gi;
  const found: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(jdText)) !== null) {
    // "founded 12 years ago", "a 5 year warranty": not an experience bar.
    if (/^\W{0,3}(ago|old|warranty|anniversary|in business|of history)\b/i.test(jdText.slice(re.lastIndex, re.lastIndex + 20))) continue;
    const n = Number(m[1]);
    // Ignore absurd values and "within 2 years" style noise above 20.
    if (n >= 1 && n <= 20) found.push(n);
  }
  if (!found.length) return null;
  // The smallest stated figure is the real bar; larger ones are usually
  // "5-8 years" upper bounds or unrelated.
  return Math.min(...found);
}

export function analyzeJd(jdText: string, jobTitle: string): JdAnalysis {
  const banded = bandLines(jdText);

  // canonical -> accumulated signal
  const acc = new Map<string, Keyword>();
  const altGroups: string[][] = [];

  for (const { line, band } of banded) {
    if (band === 'ignore') continue;
    const norm = normalize(line);
    if (!norm) continue;

    const bandWeight = band === 'required' ? 3 : band === 'preferred' ? 1 : 2;
    const consumed: Array<[number, number]> = [];

    for (const g of alternativesInLine(norm)) {
      const hit = altGroups.find((m) => g.some((x) => m.includes(x)));
      if (hit) {
        for (const x of g) if (!hit.includes(x)) hit.push(x);
      } else {
        altGroups.push(g);
      }
    }

    for (const { variant, canonical, family } of VARIANT_INDEX) {
      const count = countPhrase(norm, variant);
      if (!count) continue;

      // Longest-first ordering means a longer variant already claimed this span;
      // skip shorter ones that sit inside it ("selenium" within "selenium webdriver").
      const idx = firstFreeIndex(norm, variant, consumed);
      if (idx < 0) continue;
      consumed.push([idx, idx + variant.length]);

      const existing = acc.get(canonical);
      if (existing) {
        existing.occurrences += count;
        existing.weight = Math.max(existing.weight, bandWeight);
        existing.required ||= band === 'required';
        // Prefer the spelling from the strongest band.
        if (band === 'required') existing.surface = variant;
      } else {
        acc.set(canonical, {
          canonical,
          surface: variant,
          family,
          required: band === 'required',
          weight: bandWeight,
          occurrences: count,
        });
      }
    }
  }

  const all = [...acc.values()];
  // Anything named three or more times is a real requirement even if the JD
  // never put it under a "Requirements" heading.
  for (const k of all) {
    if (k.occurrences >= 3) k.required = true;
  }

  const disqualifiers = DISQUALIFIER_PATTERNS
    .filter(({ re }) => re.test(jdText))
    .map(({ label }) => label);

  const titleTokens = normalize(jobTitle)
    .split(' ')
    .filter((t) => t.length > 2 && !['the', 'and', 'for', 'with'].includes(t));

  return {
    alternativeGroups: altGroups,
    mustHave: all.filter((k) => k.required).sort((a, b) => b.weight - a.weight || b.occurrences - a.occurrences),
    niceToHave: all.filter((k) => !k.required).sort((a, b) => b.occurrences - a.occurrences),
    yearsRequired: extractYearsRequired(jdText),
    disqualifiers,
    titleTokens,
  };
}

// --------------------------------------------------------------------------
// resume inventory
// --------------------------------------------------------------------------

export function inventoryResume(resumeText: string): Map<string, ResumeSkill> {
  const inv = new Map<string, ResumeSkill>();

  for (const raw of resumeText.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const norm = normalize(line);

    for (const { variant, canonical, family } of VARIANT_INDEX) {
      if (!countPhrase(norm, variant)) continue;
      const existing = inv.get(canonical);
      if (existing) {
        if (existing.evidence.length < 4 && !existing.evidence.includes(line)) {
          existing.evidence.push(line);
        }
      } else {
        inv.set(canonical, { canonical, surface: variant, family, evidence: [line] });
      }
    }
  }

  return inv;
}

/** Rough years of experience from date ranges like "Jan 2021 - Present". */
const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};
const RANGE_RE = /\b(?:(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+)?((?:19|20)\d{2})\s*(?:-|–|—|to)\s*(?:(?:(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+)?((?:19|20)\d{2})|(present|current|now|till date|date))\b/gi;
const EDU_HEADING = /^\s*(education|academic|academics|qualifications?|educational background|certifications?)\b/i;
const OTHER_HEADING = /^\s*(experience|work experience|professional experience|employment|work history|projects?|skills|summary|profile|achievements|publications|internships?)\b/i;
const EDU_LINE = /\b(b\.?\s?tech|m\.?\s?tech|b\.?e\b|b\.?sc|m\.?sc|bachelor|master|mba|ph\.?d|diploma|degree|university|college|school|institute of|cgpa|gpa|ssc|hsc|intermediate|class (x|xii|10|12))\b/i;
const INTERN_LINE = /\b(intern|internship|trainee|apprentice)\b/i;

/**
 * Years of work experience, from the date ranges of roles. Education and
 * certification dates do not count (a 2021-2025 degree is not four years of
 * work), and internships count at half. Overlapping roles are merged. Returns
 * 0 for a resume with no work ranges, so a fresher reads as a fresher, and
 * null only when the resume has no dates at all.
 */
export function estimateYears(resumeText: string, now = new Date()): number | null {
  if (!/(19|20)\d{2}/.test(resumeText)) return null;
  const nowMonth = now.getFullYear() * 12 + now.getMonth();
  const spans: Array<{ from: number; to: number; weight: number }> = [];
  let inEducation = false;
  const lines = resumeText.split('\n');
  lines.forEach((line, idx) => {
    if (EDU_HEADING.test(line) && line.trim().length < 40) { inEducation = true; return; }
    if (OTHER_HEADING.test(line) && line.trim().length < 40) { inEducation = false; return; }
    if (inEducation || EDU_LINE.test(line)) return;
    const context = `${lines[idx - 1] ?? ''} ${line}`;
    const weight = INTERN_LINE.test(context) ? 0.5 : 1;
    for (const m of line.matchAll(RANGE_RE)) {
      const fromMonth = Number(m[2]) * 12 + (m[1] ? MONTHS[m[1].slice(0, 3).toLowerCase()]! : 0);
      const toMonth = m[5]
        ? nowMonth
        : Number(m[4]) * 12 + (m[3] ? MONTHS[m[3].slice(0, 3).toLowerCase()]! : 11);
      if (toMonth >= fromMonth && toMonth <= nowMonth + 1 && toMonth - fromMonth < 600) {
        spans.push({ from: fromMonth, to: toMonth + 1, weight });
      }
    }
  });
  if (!spans.length) return 0;
  // Merge overlaps per weight class so two concurrent jobs are not counted twice.
  let months = 0;
  for (const w of [1, 0.5]) {
    const list = spans.filter((s) => s.weight === w).sort((a, b) => a.from - b.from);
    let cur: { from: number; to: number } | null = null;
    for (const s of list) {
      if (cur && s.from <= cur.to) cur.to = Math.max(cur.to, s.to);
      else { if (cur) months += (cur.to - cur.from) * w; cur = { from: s.from, to: s.to }; }
    }
    if (cur) months += (cur.to - cur.from) * w;
  }
  return Math.round((months / 12) * 10) / 10;
}

const SENIOR_TITLE = /\b(senior|sr\.?|lead|staff|principal|head|director|manager|architect|vp|chief|founding)\b/i;
const JUNIOR_TITLE = /\b(junior|jr\.?|entry|graduate|grad|associate|trainee|fresher|new grad|early career)\b/i;
const INTERN_TITLE = /\b(intern|internship|co-?op|apprentice)\b/i;

/** The level a job title asks for, as far as the title says. */
export function titleLevel(title: string): 'internship' | 'junior' | 'senior' | 'unknown' {
  if (INTERN_TITLE.test(title)) return 'internship';
  if (SENIOR_TITLE.test(title)) return 'senior';
  if (JUNIOR_TITLE.test(title)) return 'junior';
  return 'unknown';
}

// --------------------------------------------------------------------------
// coverage
// --------------------------------------------------------------------------

export function computeCoverage(
  jd: JdAnalysis,
  inventory: Map<string, ResumeSkill>,
  opts: { resumeTitleText?: string; candidateYears?: number | null; jobTitle?: string; titleFit?: 'wanted' | 'near' | 'other' } = {}
): Coverage {
  const covered: Keyword[] = [];
  const missingMust: Keyword[] = [];
  const missingNice: Keyword[] = [];

  /** A requirement is met directly, or by any alternative the JD allowed. */
  const satisfied = (canonical: string): boolean => {
    if (inventory.has(canonical)) return true;
    if ((IMPLIED_BY[canonical] ?? []).some((s) => inventory.has(s))) return true;
    const group = jd.alternativeGroups.find((g) => g.includes(canonical));
    return group ? group.some((alt) => inventory.has(alt)) : false;
  };

  let mustWeight = 0;
  let mustHit = 0;
  for (const k of jd.mustHave) {
    mustWeight += k.weight;
    if (satisfied(k.canonical)) {
      mustHit += k.weight;
      covered.push(k);
    } else {
      missingMust.push(k);
    }
  }

  let niceWeight = 0;
  let niceHit = 0;
  for (const k of jd.niceToHave) {
    niceWeight += k.weight;
    if (satisfied(k.canonical)) {
      niceHit += k.weight;
      covered.push(k);
    } else {
      missingNice.push(k);
    }
  }

  // Few recognised requirements say little: two matched keywords out of two
  // is not a 100% fit. Blend toward an even prior worth three keywords.
  const PRIOR = 3;
  const mustHaveCoverage = (mustHit + PRIOR * 0.5) / (mustWeight + PRIOR);
  const niceToHaveCoverage = niceWeight ? (niceHit + 1) / (niceWeight + 2) : 0.5;

  // Title alignment: how many words of the job title appear in the resume's own
  // headline/title area. Catches "QA Engineer" applying to "Data Engineer".
  const titleHaystack = normalize(opts.resumeTitleText ?? '');
  const wordOverlap = jd.titleTokens.length
    ? jd.titleTokens.filter((t) => titleHaystack.includes(t)).length / jd.titleTokens.length
    : 0.5;
  // Same kind of role under another name ("Machine Learning Engineer" for an AI
  // engineer) is full alignment; sharing only a word like "Engineer" is not.
  const titleAlignment =
    opts.titleFit === 'wanted' ? 1
    : opts.titleFit === 'near' ? Math.max(0.6, Math.min(0.8, wordOverlap))
    : opts.titleFit === 'other' ? Math.min(0.4, wordOverlap)
    : wordOverlap;

  // Seniority: the posting's stated years, or what its title implies.
  const level = titleLevel(opts.jobTitle ?? '');
  const required = jd.yearsRequired ?? (level === 'senior' ? 4 : null);
  const years = opts.candidateYears;
  let seniorityFit = 1;
  if (required != null && years != null) seniorityFit = Math.max(0, Math.min(1, years / required));

  let score = Math.round(
    100 * (0.5 * mustHaveCoverage + 0.1 * niceToHaveCoverage + 0.15 * titleAlignment + 0.25 * seniorityFit)
  );

  // Hard ceilings: no keyword overlap makes up for missing years. A role asking
  // for 3+ years, or a Lead/Senior title, is not a strong match for a fresher.
  const caps: string[] = [];
  if (required != null && years != null && years + 0.5 < required) {
    const gap = required - years;
    const cap = gap >= 3 ? 45 : gap >= 2 ? 55 : 65;
    if (score > cap) { score = cap; caps.push(`asks for ${required}+ years; resume shows about ${years}`); }
  }
  if (level === 'senior' && years != null && years < 3 && score > 50) {
    score = 50;
    caps.push('senior or lead role');
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    covered,
    missingMust,
    missingNice,
    breakdown: { mustHaveCoverage, niceToHaveCoverage, titleAlignment, seniorityFit, yearsRequired: required, candidateYears: years ?? null, caps },
  };
}

export { CANONICAL_INDEX };
