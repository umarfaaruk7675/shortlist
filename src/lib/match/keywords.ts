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

import { VARIANT_INDEX, CANONICAL_INDEX, type SkillEntry } from './taxonomy';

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
];

const PREFERRED_CUES = [
  'preferred', 'nice to have', 'nice-to-have', 'bonus', 'plus', 'desirable',
  'good to have', 'advantageous', 'ideally', 'a plus',
];

const IGNORE_CUES = [
  'benefit', 'perks', 'what we offer', 'about us', 'our values', 'equal opportunity',
  'eeo', 'diversity', 'compensation', 'salary range',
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
function isHeading(line: string): boolean {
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

/** Canonical skills mentioned in a span, in order of appearance. */
function canonicalsIn(normLine: string): string[] {
  const found: Array<{ canonical: string; at: number }> = [];
  const consumed: Array<[number, number]> = [];
  for (const { variant, canonical } of VARIANT_INDEX) {
    const at = normLine.indexOf(variant);
    if (at < 0) continue;
    if (!countPhrase(normLine, variant)) continue;
    if (consumed.some(([st, en]) => at >= st && at < en)) continue;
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
      const idx = norm.indexOf(variant);
      if (consumed.some(([s, e]) => idx >= s && idx < e)) continue;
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
export function estimateYears(resumeText: string): number | null {
  const re = /(19|20)\d{2}/g;
  const years = (resumeText.match(re) ?? []).map(Number);
  if (years.length < 2) return null;
  const earliest = Math.min(...years);
  const now = new Date().getFullYear();
  const span = now - earliest;
  return span > 0 && span <= 50 ? span : null;
}

// --------------------------------------------------------------------------
// coverage
// --------------------------------------------------------------------------

export function computeCoverage(
  jd: JdAnalysis,
  inventory: Map<string, ResumeSkill>,
  opts: { resumeTitleText?: string; candidateYears?: number | null } = {}
): Coverage {
  const covered: Keyword[] = [];
  const missingMust: Keyword[] = [];
  const missingNice: Keyword[] = [];

  /** A requirement is met directly, or by any alternative the JD allowed. */
  const satisfied = (canonical: string): boolean => {
    if (inventory.has(canonical)) return true;
    const group = jd.alternativeGroups.find((g) => g.includes(canonical));
    return group ? group.some((alt) => inventory.has(alt)) : false;
  };

  let mustWeight = 0;
  let mustHit = 0;
  for (const k of jd.mustHave) {
    mustWeight += k.weight;
    if (satisfied(k.canonical)) {
      mustHit += k.weight;
      if (inventory.has(k.canonical)) covered.push(k);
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

  const mustHaveCoverage = mustWeight ? mustHit / mustWeight : 1;
  const niceToHaveCoverage = niceWeight ? niceHit / niceWeight : 1;

  // Title alignment: how many words of the job title appear in the resume's own
  // headline/title area. Catches "QA Engineer" applying to "Data Engineer".
  const titleHaystack = normalize(opts.resumeTitleText ?? '');
  const titleAlignment = jd.titleTokens.length
    ? jd.titleTokens.filter((t) => titleHaystack.includes(t)).length / jd.titleTokens.length
    : 0.5;

  // Seniority: full credit at or above the bar, partial below, never negative.
  let seniorityFit = 1;
  if (jd.yearsRequired != null && opts.candidateYears != null) {
    seniorityFit = Math.max(0, Math.min(1, opts.candidateYears / jd.yearsRequired));
  }

  const score = Math.round(
    100 * (0.55 * mustHaveCoverage + 0.15 * niceToHaveCoverage + 0.2 * titleAlignment + 0.1 * seniorityFit)
  );

  return {
    score: Math.max(0, Math.min(100, score)),
    covered,
    missingMust,
    missingNice,
    breakdown: { mustHaveCoverage, niceToHaveCoverage, titleAlignment, seniorityFit },
  };
}

export { CANONICAL_INDEX };
