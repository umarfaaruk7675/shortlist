/**
 * Resume tailoring.
 *
 * The rule that shapes this whole module: tailoring may re-word, re-order and
 * re-emphasise what the candidate has actually done. It may not add a skill
 * they do not have. That is not only an ethics line — a resume claiming
 * Kubernetes will fail the first screening call, so fabrication is also just
 * bad at the job it is meant to do.
 *
 * We enforce the rule twice:
 *   - in the prompt, by handing the model a closed vocabulary; and
 *   - after generation, by re-running the resume inventory over the output and
 *     rejecting any canonical skill that was not in the input inventory.
 *
 * The second check is the one that counts, because it does not depend on the
 * model behaving.
 */

import { inventoryResume, type Coverage, type JdAnalysis, type ResumeSkill } from '../match/keywords';

export interface TailorInput {
  resumeText: string;
  inventory: Map<string, ResumeSkill>;
  jd: JdAnalysis;
  coverage: Coverage;
  jobTitle: string;
  companyName: string;
  mode: 'off' | 'reword';
}

export interface TailorResult {
  resumeText: string;
  coverLetter: string | null;
  /** Keywords we surfaced, in the JD's own spelling. */
  keywordsApplied: Array<{ canonical: string; surfacedAs: string }>;
  /** Real shortfalls, passed through to the user. Never written into the CV. */
  gaps: string[];
  violations: string[];
}

/**
 * Keywords worth surfacing: ones the JD wants AND the candidate genuinely has.
 * Ordered so the strongest requirements get attention first.
 */
export function surfaceableKeywords(jd: JdAnalysis, inventory: Map<string, ResumeSkill>) {
  return [...jd.mustHave, ...jd.niceToHave]
    .filter((k) => inventory.has(k.canonical))
    .map((k) => ({
      canonical: k.canonical,
      // Echo the JD's spelling: ATS keyword filters are mostly literal, so
      // "CI/CD" and "continuous integration" are not interchangeable to them.
      surfacedAs: k.surface,
      evidence: inventory.get(k.canonical)!.evidence,
      required: k.required,
      weight: k.weight,
    }))
    .sort((a, b) => Number(b.required) - Number(a.required) || b.weight - a.weight);
}

export const ATS_FORMAT_RULES = `
ATS-SAFE FORMATTING (non-negotiable):
- One column. No tables, text boxes, columns, headers, footers, images, icons or charts.
  Most parsers read these out of order or drop them entirely.
- Contact details as plain lines in the body, never in a page header.
- Use these exact section headings, in this order, omitting any with no content:
  Summary / Skills / Experience / Projects / Education / Certifications
  Parsers match on these literal words; "Where I've Worked" will not be recognised.
- Each role: "Job Title | Company | City, Country | MMM YYYY - MMM YYYY".
  Consistent date format throughout; use "Present" for current roles.
- Bullets start with "- " and a past-tense action verb. No emoji, no glyph bullets.
- Spell out an acronym once with the short form in brackets: "Continuous Integration (CI/CD)".
  That way the resume matches whichever form the filter searches for.
- No hyperlinks carrying essential text; write the URL out.
- Standard fonts only. No tracked changes or comments.
`.trim();

export function buildTailorPrompt(input: TailorInput): string {
  const surfaceable = surfaceableKeywords(input.jd, input.inventory);
  const allowed = [...input.inventory.keys()].sort();

  return `You are rewriting one resume for one specific job. Return only the rewritten resume as plain text.

TARGET ROLE: ${input.jobTitle} at ${input.companyName}

KEYWORDS TO SURFACE — use exactly these spellings where the candidate's real
experience supports them. Each is followed by the evidence from their current
resume that justifies it:
${surfaceable.map((k) => `- "${k.surfacedAs}"${k.required ? ' (hard requirement)' : ''}\n    evidence: ${k.evidence[0] ?? '(none)'}`).join('\n')}

CLOSED VOCABULARY — the candidate's verified skills:
${allowed.join(', ')}

ABSOLUTE CONSTRAINTS:
1. Do not introduce any technology, tool, certification or employer that does
   not already appear in the current resume. If a keyword is not in the closed
   vocabulary above, it must not appear in your output.
2. Do not change employers, job titles, dates, or degree names.
3. Do not inflate scope. "Supported" does not become "led". "Contributed to"
   does not become "owned".
4. You may re-word bullets, re-order them, merge weak ones, and move the most
   relevant experience higher. That is the entire scope of your edit.
5. Keep it to the same length or shorter.

FORMAT FOR THIS REWRITE:
- Plain text, one column, no markdown (no **, #, tables or emoji).
- Keep the section headings the resume already uses.
- Copy every line that contains a date exactly as it is, character for character:
  employer, title, city and dates stay together on that line.
- Bullets start with "- ". Do not spell out acronyms or add expansions.
- Do not add any word, name, tool or number that is not already in the resume,
  except the exact keyword spellings listed above.

CURRENT RÉSUMÉ:
${input.resumeText}`;
}

/**
 * The guarantee. Re-inventory the generated resume and compare against what the
 * candidate actually had. Anything new is a fabrication, whatever the model
 * intended, and the caller must discard the output.
 */
export function validateNoFabrication(
  originalInventory: Map<string, ResumeSkill>,
  generatedResume: string
): { ok: boolean; invented: string[] } {
  const after = inventoryResume(generatedResume);
  const invented = [...after.keys()].filter((canonical) => !originalInventory.has(canonical));
  return { ok: invented.length === 0, invented };
}

/** Employers and dates must survive the rewrite untouched. */
export function validateFactsPreserved(
  originalResume: string,
  generatedResume: string
): { ok: boolean; missing: string[] } {
  const years = (text: string) => new Set((text.match(/\b(19|20)\d{2}\b/g) ?? []));
  const before = years(originalResume);
  const after = years(generatedResume);
  const missing = [...before].filter((y) => !after.has(y));
  return { ok: missing.length === 0, missing };
}

const MONTH_YEAR = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(19|20)\d{2}\b/gi;

/** Verbs a rewrite may put at the start of a bullet without the original using them. */
const REWORD_VERBS = new Set([
  'built', 'created', 'designed', 'developed', 'delivered', 'drove', 'implemented', 'improved', 'led',
  'managed', 'owned', 'reduced', 'increased', 'automated', 'wrote', 'tested', 'maintained', 'migrated',
  'optimized', 'optimised', 'launched', 'shipped', 'collaborated', 'worked', 'supported', 'analyzed',
  'analysed', 'established', 'introduced', 'streamlined', 'resolved', 'mentored', 'coordinated',
  'contributed', 'partnered', 'performed', 'conducted', 'executed', 'validated', 'verified', 'documented',
  'prepared', 'trained', 'used', 'applied', 'handled', 'ran', 'set', 'helped', 'achieved', 'cut', 'raised',
  'the', 'a', 'an', 'and', 'with', 'for', 'to', 'in', 'on', 'of', 'by', 'as', 'at', 'from', 'across',
  'experienced', 'skilled', 'proficient', 'responsible', 'results', 'summary', 'experience', 'projects',
  'education', 'skills', 'certifications', 'achievements', 'languages', 'profile', 'objective',
  'professional', 'technical', 'work', 'key', 'core', 'competencies', 'highlights', 'present',
]);

const clean = (raw: string) => raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, '');

/** Every word of a text, lowercased, as whole tokens ("100" is not "10"). */
function allTokens(text: string): Set<string> {
  return new Set(text.split(/\s+/).map((w) => clean(w).toLowerCase()).filter(Boolean));
}

/** Names, tools, numbers: tokens a rewrite may move but must never introduce. */
function factTokens(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const words = line.split(/\s+/).filter(Boolean);
    words.forEach((raw, i) => {
      const w = clean(raw);
      if (!w) return;
      const sentenceStart = i === 0 || /[.!?:;•\-–]$/.test(words[i - 1]!);
      const special = /\d|[+#/]|[a-z][A-Z]|^[A-Z]{2,}$/.test(w);
      const capital = /^\p{Lu}/u.test(w);
      // At the start of a bullet only a known rewording verb is exempt;
      // "- Ansible ..." or "- Zorblax ..." still counts as a new term.
      if (special || (capital && !(sentenceStart && REWORD_VERBS.has(w.toLowerCase())))) out.push(w.toLowerCase());
    });
  }
  return out;
}

/** The facts on a dated line: its capitalised words, years and month-years. */
function lineFacts(line: string): string[] {
  const words = line.split(/\s+/).map(clean).filter(Boolean);
  return words.filter((w) => /^\p{Lu}/u.test(w) || /^(19|20)\d{2}$/.test(w)).map((w) => w.toLowerCase());
}

/**
 * The stricter guarantee the skill taxonomy alone cannot give: a rewrite may
 * not introduce any name, tool, number or capitalised term the original lacks
 * (whole tokens, so "10" is not found inside "100"), and every dated line
 * (employer, title, dates) must survive intact on a single line, so dates
 * cannot move between employers. Reordering whole lines is fine.
 */
export function validateNoNewTerms(
  originalResume: string,
  generatedResume: string,
  /** JD spellings of skills the candidate verifiably has (surfaceableKeywords). */
  allowedSpellings: string[] = []
): { ok: boolean; problems: string[] } {
  const before = allTokens(originalResume);
  for (const s of allowedSpellings) for (const t of allTokens(s)) before.add(t);
  const added = [...new Set(factTokens(generatedResume))]
    .filter((t) => !before.has(t) && !REWORD_VERBS.has(t));

  const dates = (t: string) => new Set((t.match(MONTH_YEAR) ?? []).map((d) => d.toLowerCase().replace(/\s+/g, ' ')));
  const genDates = dates(generatedResume);
  const lostDates = [...dates(originalResume)].filter((d) => !genDates.has(d));

  const genLines = generatedResume.split('\n').map(allTokens);
  const brokenLines: string[] = [];
  for (const line of originalResume.split('\n')) {
    if (!/\b(19|20)\d{2}\b/.test(line)) continue;
    const facts = lineFacts(line);
    if (!genLines.some((g) => facts.every((f) => g.has(f)))) brokenLines.push(line.trim().slice(0, 60));
  }
  const problems = [...added.map((t) => `added ${t}`), ...lostDates.map((d) => `changed ${d}`), ...brokenLines.map((l) => `altered "${l}"`)];
  return { ok: problems.length === 0, problems };
}

/** Gaps shown to the user — the reason an application gets held rather than sent. */
export function describeGaps(coverage: Coverage, jd: JdAnalysis): string[] {
  const gaps: string[] = [];
  for (const k of coverage.missingMust) {
    gaps.push(`Requires ${k.surface}, which is not evidenced in your resume`);
  }
  for (const d of jd.disqualifiers) {
    gaps.push(d);
  }
  if (jd.yearsRequired != null && coverage.breakdown.seniorityFit < 1) {
    gaps.push(`Asks for ${jd.yearsRequired}+ years`);
  }
  return gaps;
}
