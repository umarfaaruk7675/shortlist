/**
 * Job title families, so Browse can show roles that fit what the user is
 * looking for, and similar roles when there are few exact ones.
 *
 * Patterns are Postgres regular expressions, matched case-insensitively
 * against job titles. Words are bounded with (^|[^a-z0-9]) ... ([^a-z0-9]|$)
 * instead of \m \M so no backslashes have to pass through the URL.
 */

export interface RoleFamily {
  id: string;
  label: string;
  /** Phrases that put a title in this family. */
  terms: string[];
  /** Families that are close enough to show when exact matches run short. */
  near: string[];
}

export const ROLE_FAMILIES: RoleFamily[] = [
  { id: 'ai', label: 'AI and ML', near: ['data', 'python', 'software'],
    terms: ['ai', 'ml', 'ai/ml', 'ai-ml', 'artificial intelligence', 'machine learning', 'deep learning', 'nlp', 'computer vision', 'data scientist', 'data science', 'llm', 'llms', 'genai', 'gen ai', 'generative ai', 'mlops', 'applied scientist', 'research scientist', 'prompt engineer', 'ai engineer', 'ml engineer'] },
  { id: 'data', label: 'Data and analytics', near: ['ai', 'python'],
    terms: ['data analyst', 'data analytics', 'business analyst', 'business intelligence', 'bi developer', 'bi analyst', 'power bi', 'tableau', 'data engineer', 'analytics', 'sql developer', 'mis executive', 'mis analyst', 'reporting analyst', 'etl developer'] },
  { id: 'python', label: 'Python', near: ['backend', 'software', 'ai'],
    terms: ['python', 'django', 'flask', 'fastapi'] },
  { id: 'frontend', label: 'Frontend', near: ['fullstack', 'software', 'mobile'],
    terms: ['frontend', 'front end', 'front-end', 'react', 'reactjs', 'react.js', 'angular', 'vue', 'ui developer', 'javascript', 'next.js', 'nextjs', 'web developer', 'web designer'] },
  { id: 'backend', label: 'Backend', near: ['fullstack', 'software', 'python'],
    terms: ['backend', 'back end', 'back-end', 'node', 'node.js', 'nodejs', 'java developer', 'golang', 'go developer', 'api developer', '.net developer', 'php developer', 'ruby'] },
  { id: 'fullstack', label: 'Full stack', near: ['frontend', 'backend', 'software'],
    terms: ['full stack', 'fullstack', 'full-stack', 'mern', 'mean stack'] },
  { id: 'software', label: 'Software engineering', near: ['fullstack', 'backend'],
    terms: ['software engineer', 'software developer', 'software development engineer', 'sde', 'sde-1', 'sde 1', 'programmer', 'graduate engineer trainee', 'associate software engineer', 'associate engineer', 'trainee engineer', 'engineer trainee', 'technology analyst'] },
  { id: 'devops', label: 'DevOps and cloud', near: ['software', 'backend'],
    terms: ['devops', 'cloud engineer', 'cloud', 'sre', 'site reliability', 'aws', 'azure', 'gcp', 'platform engineer', 'infrastructure engineer', 'system administrator', 'linux administrator'] },
  { id: 'qa', label: 'Testing and QA', near: ['software'],
    terms: ['qa', 'quality assurance', 'test engineer', 'tester', 'testing', 'automation test', 'sdet', 'test analyst'] },
  { id: 'mobile', label: 'Mobile', near: ['frontend', 'software'],
    terms: ['android', 'ios', 'flutter', 'react native', 'mobile developer', 'mobile engineer', 'kotlin', 'swift'] },
  { id: 'security', label: 'Security', near: ['devops', 'software'],
    terms: ['security', 'cyber', 'cybersecurity', 'soc analyst', 'penetration', 'infosec', 'vapt'] },
  { id: 'design', label: 'Design', near: ['frontend', 'marketing'],
    terms: ['ui/ux', 'ux', 'ui designer', 'product designer', 'graphic designer', 'visual designer', 'designer'] },
  { id: 'support', label: 'Customer and tech support', near: ['ops'],
    terms: ['customer support', 'customer service', 'customer success', 'customer care', 'technical support', 'tech support', 'service desk', 'help desk', 'helpdesk', 'voice process', 'non voice', 'non-voice', 'call center', 'contact center', 'chat support'] },
  { id: 'ops', label: 'Operations', near: ['support', 'finance'],
    terms: ['operations', 'process associate', 'back office', 'data entry', 'operations analyst', 'operations executive', 'associate operations', 'new associate', 'process executive'] },
  { id: 'hr', label: 'HR and recruiting', near: ['ops'],
    terms: ['hr', 'human resources', 'recruiter', 'recruitment', 'talent acquisition', 'people operations', 'hr executive', 'hr generalist'] },
  { id: 'marketing', label: 'Sales and marketing', near: ['design', 'ops'],
    terms: ['sales', 'business development', 'bde', 'bdr', 'sdr', 'marketing', 'digital marketing', 'seo', 'content writer', 'social media', 'growth', 'inside sales'] },
  { id: 'finance', label: 'Finance and accounts', near: ['ops', 'data'],
    terms: ['accountant', 'accounts', 'finance', 'financial analyst', 'audit', 'auditor', 'tax', 'accounts payable', 'accounts receivable', 'payroll'] },
];

const BY_ID = new Map(ROLE_FAMILIES.map((f) => [f.id, f]));

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, (c) => (c === '/' || c === '-' ? c : `[${c}]`));

/** One Postgres regex for a set of phrases, matched as whole words. */
export function titleRegex(terms: string[]): string {
  const alt = [...new Set(terms.map((t) => t.toLowerCase().trim()).filter(Boolean))].map(escapeRe).join('|');
  return `(^|[^a-z0-9])(${alt})([^a-z0-9]|$)`;
}

const GENERIC = new Set(['engineer', 'developer', 'senior', 'junior', 'jr', 'sr', 'lead', 'intern', 'internship', 'trainee', 'fresher', 'associate', 'executive', 'specialist', 'manager', 'the', 'and', 'of', 'for', 'in', 'i', 'ii', 'iii']);

/** Families whose phrases appear in the title the user is looking for. */
export function familiesFor(title: string): RoleFamily[] {
  const t = ` ${title.toLowerCase()} `;
  return ROLE_FAMILIES.filter((f) => f.terms.some((term) => new RegExp(`(^|[^a-z0-9])${escapeRe(term)}([^a-z0-9]|$)`).test(t)));
}

/**
 * Piece-work titles from AI-training and research platforms ("Transcription -
 * French - AI Training", "Search rater"). They carry words like "AI" but are
 * not the careers behind them, so profile matching leaves them out unless the
 * user's own titles ask for this kind of work.
 */
export const GIG_TITLE_REGEX = titleRegex([
  'ai training', 'ai trainer', 'ai tutor', 'train ai', 'training ai', 'transcription', 'transcriber', 'annotation',
  'annotator', 'data labeling', 'data labelling', 'labeler', 'labeller', 'rater', 'search evaluator', 'ai evaluator',
  'research participant', 'participant', 'language expert', 'writing expert', 'freelance writer', 'paid survey',
]);

export interface RolePlan {
  /** Regex for titles that match what the user asked for. */
  exact: string;
  /** Regex that also takes in similar roles. */
  wide: string;
  exactLabels: string[];
  nearLabels: string[];
  /** Titles to leave out (gig work), or null when the user is after such work. */
  exclude: string | null;
}

/**
 * From the user's wanted titles, the title patterns Browse should show: their
 * own families (plus the titles themselves) and, for when that is thin, the
 * neighbouring families. Null when there are no titles to go on.
 */
export function rolePlan(titles: string[]): RolePlan | null {
  const clean = titles.map((t) => t.trim()).filter(Boolean);
  if (!clean.length) return null;
  const fams = new Map<string, RoleFamily>();
  const own: string[] = [];
  for (const t of clean) {
    for (const f of familiesFor(t)) fams.set(f.id, f);
    // The title itself, and its distinctive words when no family knew it.
    // The title itself, plus its distinctive words ("blockchain" from
    // "Blockchain developer") when no family knows it.
    own.push(t);
    if (!familiesFor(t).length) own.push(...t.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 2 && !GENERIC.has(w)));
  }
  const exactTerms = [...own, ...[...fams.values()].flatMap((f) => f.terms)];
  const near = new Map<string, RoleFamily>();
  for (const f of fams.values()) for (const id of f.near) if (!fams.has(id) && BY_ID.has(id)) near.set(id, BY_ID.get(id)!);
  return {
    exact: titleRegex(exactTerms),
    wide: titleRegex([...exactTerms, ...[...near.values()].flatMap((f) => f.terms)]),
    exclude: clean.some((t) => new RegExp(GIG_TITLE_REGEX, 'i').test(t)) ? null : GIG_TITLE_REGEX,
    exactLabels: [...fams.values()].map((f) => f.label),
    nearLabels: [...near.values()].map((f) => f.label),
  };
}
