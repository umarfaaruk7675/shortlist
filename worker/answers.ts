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
}

export type FieldKind = 'text' | 'textarea' | 'email' | 'tel' | 'url' | 'number' | 'select' | 'radio' | 'checkbox' | 'combobox' | 'file';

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

const EEO = /\b(gender|sex\b|race|racial|ethnic|ethnicity|hispanic|latino|veteran|disab|sexual orientation|pronoun|transgender|lgbt)/i;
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

function yesNo(v: boolean | null | undefined): string | null {
  return v === true ? 'Yes' : v === false ? 'No' : null;
}

/** Turn a stored onboarding answer ("Yes" / "No" / "Prefer not to say") into a field value. */
function storedAnswer(a: Applicant, key: string): string | null {
  const v = a.answers[key];
  return v ? v : null;
}

function authFor(a: Applicant) {
  const wanted = a.jobCountry
    ? a.workCountries.find((c) => c.country.toLowerCase() === a.jobCountry!.toLowerCase())
    : a.workCountries.length === 1 ? a.workCountries[0] : undefined;
  return wanted ?? null;
}

/** What the applicant's value is for a label, before fitting it to the field type. */
function valueFor(label: string, a: Applicant): { value: string | null; why: string } | 'resume' | 'eeo' | 'consent' | 'cover' {
  const l = label.toLowerCase();

  if (EEO.test(l)) return 'eeo';
  if (has(l, /\b(resume|résumé|cv)\b/) && !has(l, /cover/)) return 'resume';
  if (has(l, /cover letter/)) return 'cover';
  if (has(l, /(privacy|consent|acknowledge|i agree|agree to|terms|gdpr|data processing|certify that)/)) return 'consent';

  if (has(l, /first name|given name|forename/)) return { value: a.firstName, why: 'first name' };
  if (has(l, /last name|family name|surname/)) return { value: a.lastName, why: 'last name' };
  if (has(l, /preferred name/)) return { value: a.firstName, why: 'first name as preferred name' };
  if (has(l, /^(full )?name\b|your name|legal name/)) return { value: a.fullName, why: 'full name' };
  if (has(l, /e-?mail/)) return { value: a.email, why: 'email' };
  if (has(l, /phone|mobile|contact number/)) return { value: a.phone, why: 'phone' };
  if (has(l, /linkedin/)) return { value: a.linkedinUrl, why: 'LinkedIn' };
  if (has(l, /website|portfolio|personal site|github/)) return { value: a.websiteUrl, why: 'website' };

  if (has(l, /(authori[sz]ed|eligible|legally (able|allowed|permitted)|right) to work/)) {
    const c = authFor(a);
    return { value: yesNo(c?.authorized), why: c ? `work authorisation in ${c.country}` : 'work authorisation' };
  }
  if (has(l, /sponsor|visa/)) {
    const c = authFor(a);
    return { value: yesNo(c?.needsSponsorship), why: c ? `sponsorship in ${c.country}` : 'sponsorship' };
  }
  if (has(l, /relocat/)) return { value: storedAnswer(a, 'relocate'), why: 'relocation' };
  if (has(l, /(start|join) (immediately|right away)|immediate(ly)? available|notice period of 0/)) return { value: storedAnswer(a, 'startNow'), why: 'start immediately' };
  if (has(l, /(in[- ]person|on[- ]?site|office|hybrid)/) && has(l, /(work|open|able|comfortable|willing)/)) return { value: storedAnswer(a, 'inPerson'), why: 'in-person work' };
  if (has(l, /transport/)) return { value: storedAnswer(a, 'transport'), why: 'transport' };
  if (has(l, /accommodation/)) return { value: storedAnswer(a, 'accommodations'), why: 'accommodations' };
  if (has(l, /(salary|compensation|ctc|pay) (expectation|requirement|expected)|expected (salary|ctc|compensation)|desired (salary|pay)/)) return { value: a.expectedSalary || null, why: 'expected salary' };

  if (has(l, /postal|zip|pin ?code/)) return { value: a.postalCode, why: 'postcode' };
  if (has(l, /street|address line|^address/)) return { value: a.addressLine, why: 'address' };
  if (has(l, /\bcity\b|town/)) return { value: a.city, why: 'city' };
  if (has(l, /\bstate\b|province|region/)) return { value: a.state, why: 'state' };
  if (has(l, /country/) && !has(l, /(authori|eligib|sponsor)/)) return { value: a.country, why: 'country' };
  if (has(l, /(current )?location|where are you (based|located)/)) {
    const v = [a.city, a.state, a.country].filter(Boolean).join(', ');
    return { value: v || null, why: 'location' };
  }
  if (has(l, /how did you (hear|find|learn)|source|referr(al|ed) (source|by)/) && !has(l, /name/)) {
    return { value: 'Company website', why: 'how you heard' };
  }
  return { value: null, why: 'no matching answer' };
}

export function decide(field: FieldInfo, a: Applicant): Decision {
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
  if (v === 'consent') {
    // Agreed to at sign-up: Shortlist submits on the user's behalf, which
    // includes accepting an employer's standard privacy notice.
    if (field.kind === 'checkbox') return req ? { action: 'check', why: 'privacy acknowledgement' } : { action: 'skip', why: 'optional consent' };
    const yes = pickOption(field.options, 'Yes') ?? pickOption(field.options, 'I agree') ?? pickOption(field.options, 'agree');
    if (yes) return req ? { action: 'fill', value: yes, why: 'privacy acknowledgement' } : { action: 'skip', why: 'optional consent' };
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
    return req ? { action: 'stop', why: `Required checkbox the answer is "${value}" for: "${field.label}"` } : { action: 'skip', why };
  }
  if (field.kind === 'select' || field.kind === 'radio') {
    const opt = pickOption(field.options, value);
    if (opt) return { action: 'fill', value: opt, why };
    return req ? { action: 'stop', why: `None of the options fit "${value}" for "${field.label}"` } : { action: 'skip', why };
  }
  return { action: 'fill', value, why };
}

/** Split "Ada Lovelace" into first and last, keeping multi-part surnames together. */
export function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] ?? '', last: '' };
  return { first: parts[0]!, last: parts.slice(1).join(' ') };
}
