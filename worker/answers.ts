/**
 * Decide what to put in one form field, from what the user told us in
 * onboarding. Pure and browser-free so it can be unit tested.
 *
 * The rules mirror the product's promises:
 * - Only answer from data the user gave. Never invent.
 * - Demographic (EEO) questions are never answered for the user. If one is
 *   required, pick "decline to answer" when the form offers it; otherwise
 *   stop and hand the application back.
 * - A required question with no honest answer stops the application.
 */

import { countriesIn } from '../src/lib/geo';
import { EEO, OTHER_CONSENT, PRIVACY_ONLY, isPersonal, questionKey } from '../src/lib/form-answers';
import { monthName, pickDegree, pickNamed, type EducationFacts } from './education';

export interface Applicant {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  addressLine: string;
  linkedinUrl: string;
  websiteUrl: string;
  expectedSalary: string;
  workCountries: { country: string; authorized: boolean | null; needsSponsorship: boolean | null }[];
  answers: Record<string, string>;
  /** Country the job is in, when known. Drives the work-authorisation answers. */
  jobCountry: string | null;
  citizenship?: string[];
  education?: EducationFacts | null;
  /** The user's replies for this one application, by question key. */
  given?: Record<string, string>;
  /** Replies they chose to reuse, by question key. */
  saved?: Record<string, string>;
}

export type FieldKind = 'text' | 'textarea' | 'email' | 'tel' | 'url' | 'number' | 'select' | 'radio' | 'checkbox' | 'combobox' | 'buttons' | 'multi' | 'file';

export interface FieldInfo {
  label: string;
  kind: FieldKind;
  required: boolean;
  options: string[];
}

export type Decision =
  | { action: 'fill'; value: string; why: string }
  | { action: 'check'; why: string }
  | { action: 'resume'; why: string }
  | { action: 'skip'; why: string }
  | { action: 'stop'; why: string };

const has = (label: string, re: RegExp) => re.test(label);

const DECLINE = /(decline|prefer not|don.?t wish|do not wish|not to (answer|disclose|say)|choose not|rather not)/i;

/** Pick the option that best matches a wanted answer ("Yes", "No", a country). */
export function pickOption(options: string[], wanted: string): string | null {
  const w = wanted.trim().toLowerCase();
  if (!options.length) return null;
  const exact = options.find((o) => o.trim().toLowerCase() === w);
  if (exact) return exact;
  const starts = options.find((o) => o.trim().toLowerCase().startsWith(w));
  if (starts) return starts;
  const contains = options.find((o) => o.toLowerCase().includes(w));
  return contains ?? null;
}

const YES_OPT = /^\s*(yes|y|i do|i am|i agree|i accept|i acknowledge|agree|accept|acknowledged?)\b/i;
const NO_OPT = /^\s*(no|n|i do not|i don.?t|i am not)\b/i;
const HEDGE = /\b(not sure|unsure|maybe|depends|other|prefer not|don.?t know|do not know|unknown|not applicable|n\/a)\b|^\s*n\/a\s*$/i;

/**
 * Pick the option meaning plainly yes or plainly no. "No" must never land on
 * "Not sure", and "agree" must never land on "I do not agree": anything hedged
 * or negated is rejected, and more than one candidate means it is ambiguous.
 */
export function pickYesNo(options: string[], yes: boolean): string | null {
  const hits = options.filter((o) => {
    if (HEDGE.test(o)) return false;
    if (yes) return YES_OPT.test(o) && !/\b(not|don.?t|do not|no)\b/i.test(o);
    return NO_OPT.test(o);
  });
  return hits.length === 1 ? hits[0]! : null;
}

function yesNo(v: boolean | null | undefined): string | null {
  return v === true ? 'Yes' : v === false ? 'No' : null;
}

/** Turn a stored onboarding answer ("Yes" / "No" / "Prefer not to say") into a field value. */
function storedAnswer(a: Applicant, key: string): string | null {
  const v = a.answers[key];
  return v ? v : null;
}

/** Countries a question names. A bare lowercase "us" ("work for us") is not the United States. */
function jurisdictionsIn(label: string): string[] {
  const found = countriesIn(label);
  // "work for us", "join us" are the employer; "in the US", "in the us" are the country.
  const withoutPronoun = label.replace(/\b(for|with|join|contact|tell|let|help|about|to)\s+us\b/gi, ' ');
  if (found.has('United States') && !/(united states|america|\bU\.?S\.?A?\b)/i.test(withoutPronoun)) {
    found.delete('United States');
  }
  return [...found];
}

/**
 * The work-authorisation entry that answers this question. A country named in
 * the question wins; otherwise the job's country. With neither, or with no
 * entry for that country, there is no honest answer and the field stops.
 */
function authFor(a: Applicant, label: string) {
  const named = jurisdictionsIn(label);
  if (named.length > 1) return null;
  const country = named[0] ?? a.jobCountry;
  if (!country) return null;
  return a.workCountries.find((c) => c.country.toLowerCase() === country.toLowerCase()) ?? null;
}

/** What the applicant's value is for a label, before fitting it to the field type. */
function valueFor(label: string, a: Applicant): { value: string | null; why: string } | 'resume' | 'eeo' | 'consent' | 'other-consent' | 'cover' {
  const l = label.toLowerCase();

  if (EEO.test(l)) return 'eeo';
  if (has(l, /\b(resume|résumé|cv)\b/) && !has(l, /cover/)) return 'resume';
  if (has(l, /cover letter/)) return 'cover';
  if (has(l, /(privacy|consent|acknowledge|i agree|agree to|terms|gdpr|data processing|certify that|authori[sz]e)/) && !has(l, /(authori[sz]ed|eligible) to work/)) {
    return PRIVACY_ONLY.test(l) && !OTHER_CONSENT.test(l) ? 'consent' : 'other-consent';
  }

  // "Have you shipped models on mobile?" is about skills, not a phone number.
  // Contact and address details only go into fields that ask for them.
  const aboutSkills = has(l, /\b(experience|experienced|describe|explain|have you|how (many|much|would|do|have)|why|tell us|proficien\w*|familiar|worked (with|on)|built|deployed|knowledge)\b/);
  if (!aboutSkills) {
  if (has(l, /first name|given name|forename/)) return { value: a.firstName, why: 'first name' };
  if (has(l, /last name|family name|surname/)) return { value: a.lastName, why: 'last name' };
  if (has(l, /preferred name/)) return { value: a.firstName, why: 'first name as preferred name' };
  if (has(l, /^(full )?name\b|your name|legal name/)) return { value: a.fullName, why: 'full name' };
  if (has(l, /e-?mail/)) return { value: a.email, why: 'email' };
  if (has(l, /\bphone\b|\bmobile( (number|no\.?|phone))?\s*\*?$|contact number/)) return { value: a.phone, why: 'phone' };
  if (has(l, /linkedin/)) return { value: a.linkedinUrl, why: 'LinkedIn' };
  if (has(l, /website|portfolio|personal site|github/)) return { value: a.websiteUrl, why: 'website' };
  }

  if (has(l, /(authori[sz]ed|eligible|legally (able|allowed|permitted)|right) to work/)) {
    const c = authFor(a, label);
    return { value: yesNo(c?.authorized), why: c ? `work authorisation in ${c.country}` : 'work authorisation' };
  }
  if (has(l, /sponsor|\bvisas?\b/)) {
    const c = authFor(a, label);
    return { value: yesNo(c?.needsSponsorship), why: c ? `sponsorship in ${c.country}` : 'sponsorship' };
  }
  if (has(l, /^(nationality|citizenship|country of (citizenship|nationality)|what is your (nationality|citizenship))\b/)) {
    const c = a.citizenship ?? [];
    return { value: c.length === 1 ? c[0]! : null, why: 'citizenship' };
  }
  if (has(l, /relocat/)) return { value: storedAnswer(a, 'relocate'), why: 'relocation' };
  if (has(l, /(start|join) (immediately|right away)|immediate(ly)? available|notice period of 0/)) return { value: storedAnswer(a, 'startNow'), why: 'start immediately' };
  if (has(l, /(in[- ]person|on[- ]?site|office|hybrid)/) && has(l, /(work|open|able|comfortable|willing)/) && !has(l, /(microsoft|ms) office/) && !aboutSkills) return { value: storedAnswer(a, 'inPerson'), why: 'in-person work' };
  if (has(l, /transport/)) return { value: storedAnswer(a, 'transport'), why: 'transport' };
  if (has(l, /accommodation/)) return { value: storedAnswer(a, 'accommodations'), why: 'accommodations' };
  if (has(l, /(salary|compensation|ctc|pay) (expectation|requirement|expected)|expected (salary|ctc|compensation)|desired (salary|pay)/)) return { value: a.expectedSalary || null, why: 'expected salary' };

  if (!aboutSkills) {
  if (has(l, /postal|\bzip\b|pin ?code/)) return { value: a.postalCode, why: 'postcode' };
  if (has(l, /street|address line|^address/)) return { value: a.addressLine, why: 'address' };
  if (has(l, /\bcity\b|\btown\b/)) return { value: a.city, why: 'city' };
  if (has(l, /\bstate\b|\bprovince\b|\bregion\b/)) return { value: a.state, why: 'state' };
  if (has(l, /country/) && !has(l, /(authori|eligib|sponsor)/)) return { value: a.country, why: 'country' };
  if (has(l, /(current )?location|where are you (based|located)/)) {
    const v = [a.city, a.state, a.country].filter(Boolean).join(', ');
    return { value: v || null, why: 'location' };
  }
  }
  if (has(l, /how did you (hear|find|learn)|\bsource\b|referr(al|ed) (source|by)/) && !has(l, /name/)) {
    return { value: 'Company website', why: 'how you heard' };
  }
  return { value: null, why: 'no matching answer' };
}

const OPTION_KINDS = new Set<FieldKind>(['select', 'radio', 'buttons', 'combobox', 'multi']);

/** The user's own words for this question, fitted to the field; null when they have not answered it. */
function userAnswer(field: FieldInfo, a: Applicant): Decision | null {
  if (field.kind === 'file') return null;
  const key = questionKey(field.label);
  if (!key) return null;
  const now = a.given?.[key];
  // Demographics and consents are asked every time, whatever is saved.
  const value = now ?? (isPersonal(field.label) ? undefined : a.saved?.[key]);
  if (!value) return null;
  const why = now ? 'your answer' : 'your saved answer';
  if (field.kind === 'checkbox') return /^yes$/i.test(value) ? { action: 'check', why } : null;
  if (OPTION_KINDS.has(field.kind) && field.options.length) {
    const wanted = value.split('\n');
    const hits = wanted.map((w) => field.options.find((o) => o.trim().toLowerCase() === w.trim().toLowerCase()));
    if (hits.every(Boolean) && (field.kind === 'multi' || hits.length === 1)) return { action: 'fill', value: hits.join('\n'), why };
    // Same question, different choices on this form: ask again rather than guess.
    return field.required ? { action: 'stop', why: `None of the options fit your saved answer for "${field.label}"` } : null;
  }
  return { action: 'fill', value: field.kind === 'textarea' ? value : value.replace(/\n/g, ', '), why };
}

/** School, degree, field of study and their dates. Undefined when the field is not about education. */
function educationAnswer(field: FieldInfo, a: Applicant): Decision | undefined {
  const l = field.label.toLowerCase().replace(/[*?:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (l.length > 60) return undefined;
  const e = a.education ?? null;
  const pick = (why: string, value: string | null, choose?: (options: string[]) => string | null): Decision => {
    if (field.options.length && choose) {
      const opt = choose(field.options) ?? (field.required && value ? field.options.find((o) => /^(0\s*-\s*)?other$/i.test(o.trim())) ?? null : null);
      if (opt) return { action: 'fill', value: opt, why };
      return field.required ? { action: 'stop', why: `No honest answer on file for "${field.label}"` } : { action: 'skip', why };
    }
    if (value) return { action: 'fill', value, why };
    return field.required ? { action: 'stop', why: `No honest answer on file for "${field.label}"` } : { action: 'skip', why };
  };
  if (/^(school|university|college|institution|school name|name of (school|university|college|institution)|(school|university|college)\s*(\/|or)\s*(school|university|college|institution)( name)?)$/.test(l)) {
    return pick('school', e?.school || null, (o) => (e?.school ? pickNamed(o, e.school) : null));
  }
  if (/^(degree|degree type|highest (degree|qualification|level of education|education)( (completed|attained|obtained|achieved))?|level of education|education level|qualification)$/.test(l)) {
    return pick('degree', e?.degree || null, (o) => (e ? pickDegree(o, e) : null));
  }
  if (/^(discipline|field of study|major|area of study|course of study|speciali[sz]ation|degree (subject|field))$/.test(l)) {
    return pick('field of study', e?.discipline || null, (o) => (e?.discipline ? pickNamed(o, e.discipline) : null));
  }
  const date = /^(education )?(start|end) date (month|year)$/.exec(l) ?? (/^(graduation|year of graduation|graduation year|expected graduation year)$/.test(l) ? ['', '', 'end', 'year'] : null);
  if (date) {
    const start = date[2] === 'start';
    const why = `education ${date[2]} ${date[3]}`;
    if (date[3] === 'year') {
      const y = start ? e?.startYear : e?.endYear;
      return pick(why, y ? String(y) : null, (o) => (y ? o.find((x) => x.trim() === String(y)) ?? null : null));
    }
    const m = start ? e?.startMonth : e?.endMonth;
    return pick(why, m ? monthName(m) : null, (o) => (m ? o.find((x) => x.trim().toLowerCase().startsWith(monthName(m).slice(0, 3).toLowerCase())) ?? null : null));
  }
  if (/^(c?gpa|cgpa\/percentage|gpa \(.*\))$/.test(l)) return pick('GPA', e?.score.replace(/^[a-z :]+/i, '') || null);
  return undefined;
}

export function decide(field: FieldInfo, a: Applicant): Decision {
  const mine = userAnswer(field, a);
  if (mine) return mine;
  const edu = educationAnswer(field, a);
  if (edu) return edu;
  const v = valueFor(field.label, a);
  const req = field.required;

  if (v === 'resume') {
    return field.kind === 'file' ? { action: 'resume', why: 'resume' } : req ? { action: 'stop', why: `Asks to paste a resume into "${field.label}"` } : { action: 'skip', why: 'resume text box' };
  }
  if (v === 'cover') {
    return req ? { action: 'stop', why: 'Requires a cover letter' } : { action: 'skip', why: 'optional cover letter' };
  }
  if (v === 'eeo') {
    if (!req) return { action: 'skip', why: 'demographic question left for you' };
    const decline = field.options.find((o) => DECLINE.test(o));
    if (decline) return { action: 'fill', value: decline, why: 'declined to self-identify' };
    return { action: 'stop', why: `Requires a demographic answer: "${field.label}"` };
  }
  if (v === 'other-consent') {
    // Background checks, marketing, attestations: not ours to agree to.
    return req ? { action: 'stop', why: `Asks for a consent only you can give: "${field.label}"` } : { action: 'skip', why: 'optional consent left for you' };
  }
  if (v === 'consent') {
    // Agreed to at sign-up: Shortliz submits on the user's behalf, which
    // includes accepting an employer's standard privacy notice, and nothing more.
    if (field.kind === 'checkbox') return req ? { action: 'check', why: 'privacy notice acknowledgement' } : { action: 'skip', why: 'optional consent' };
    const yes = pickYesNo(field.options, true);
    if (yes) return req ? { action: 'fill', value: yes, why: 'privacy notice acknowledgement' } : { action: 'skip', why: 'optional consent' };
    return req ? { action: 'stop', why: `Unclear consent question: "${field.label}"` } : { action: 'skip', why: 'optional consent' };
  }
  if (field.kind === 'file') {
    return req ? { action: 'stop', why: `Requires an upload: "${field.label}"` } : { action: 'skip', why: 'optional upload' };
  }

  const { value, why } = v;
  if (!value) {
    return req ? { action: 'stop', why: `No honest answer on file for "${field.label}"` } : { action: 'skip', why };
  }

  if (field.kind === 'checkbox') {
    if (/^yes$/i.test(value)) return { action: 'check', why };
    return req ? { action: 'stop', why: `Required checkbox your saved answer does not allow: "${field.label}"` } : { action: 'skip', why };
  }
  // A combobox whose list could be read is a plain choice. A long or remote list
  // is searched by typing, unless the answer is a bare Yes or No.
  if (field.kind === 'select' || field.kind === 'radio' || field.kind === 'buttons' || field.kind === 'multi' || (field.kind === 'combobox' && field.options.length)) {
    const opt = /^yes$/i.test(value) ? pickYesNo(field.options, true)
      : /^no$/i.test(value) ? pickYesNo(field.options, false)
      : pickOption(field.options, value);
    if (opt) return { action: 'fill', value: opt, why };
    // The reason is printed in public logs: name the field, never the answer.
    return req ? { action: 'stop', why: `None of the options fit your saved answer for "${field.label}"` } : { action: 'skip', why };
  }
  return { action: 'fill', value, why };
}

/** Split "Ada Lovelace" into first and last, keeping multi-part surnames together. */
export function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] ?? '', last: '' };
  return { first: parts[0]!, last: parts.slice(1).join(' ') };
}
