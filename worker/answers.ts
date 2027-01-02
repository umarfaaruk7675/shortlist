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
import { ageOn, hasFirstDegree, interned, yearsOf, type FormDetails } from '../src/lib/form-details';
import { monthName, pickDegree, pickNamed, type EducationFacts } from '../src/lib/education';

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
  details?: FormDetails;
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
  if (has(l, /(privacy|consent|acknowledge|i agree|agree to|terms|gdpr|data processing|certify that|authori[sz]e)/) && !has(l, /(authori[sz]ed|eligible) to (lawfully |legally )?work/)) {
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
  if (has(l, /website|portfolio|personal site/)) return { value: a.websiteUrl, why: 'website' };
  }

  if (has(l, /(authori[sz]ed|eligible|legally (able|allowed|permitted)|right) to (lawfully |legally )?work/)) {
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
  // Where someone wants to work is not where they live.
  if (has(l, /\b(preferred|desired|preference)\b/) && has(l, /\b(location|city|state|country|region)\b/)) return { value: null, why: 'preferred location' };
  if (has(l, /relocat/)) return { value: storedAnswer(a, 'relocate'), why: 'relocation' };
  if (has(l, /(start|join) (immediately|right away)|immediate(ly)? available|notice period of 0/)) return { value: storedAnswer(a, 'startNow'), why: 'start immediately' };
  if (has(l, /(in[- ]person|on[- ]?site|office|hybrid)/) && has(l, /(work|open|able|comfortable|willing)/) && !has(l, /(microsoft|ms) office/) && !aboutSkills) return { value: storedAnswer(a, 'inPerson'), why: 'in-person work' };
  if (has(l, /transport/)) return { value: storedAnswer(a, 'transport'), why: 'transport' };
  if (has(l, /accommodation/)) return { value: storedAnswer(a, 'accommodations'), why: 'accommodations' };
  if (has(l, /(salary|compensation|ctc|pay) (expectation|requirement|expected)|expected (annual |yearly |gross )?(salary|ctc|compensation|pay)\b|desired (annual )?(salary|pay)/)) return { value: salaryAs(l, a.expectedSalary), why: 'expected salary' };

  if (!aboutSkills) {
  if (has(l, /postal|\bzip\b|pin ?code/)) return { value: a.postalCode, why: 'postcode' };
  if (has(l, /street|address line|^address/)) return { value: a.addressLine, why: 'address' };
  if (has(l, /\bcity\b|\btown\b/)) return { value: a.city, why: 'city' };
  if (has(l, /\bstate\b|\bprovince\b|\bregion\b/)) return { value: a.state, why: 'state' };
  if (has(l, /country/) && !has(l, /(authori|eligib|sponsor)/)) return { value: a.country, why: 'country' };
  if (has(l, /(current )?location|where are you (currently )?(based|located)/)) {
    const v = [a.city, a.state, a.country].filter(Boolean).join(', ');
    return { value: v || null, why: 'location' };
  }
  }
  if (has(l, /how did you (hear|find|learn)|\bsource\b|referr(al|ed) (source|by)/) && !has(l, /name/)) {
    return { value: 'Company website', why: 'how you heard' };
  }
  return { value: null, why: 'no matching answer' };
}

/**
 * A saved yearly amount in the unit the form asks for. "12,00,000" typed into
 * a box that wants lakhs would read as twelve lakh lakhs, so anything that
 * cannot be converted safely is left for the user.
 */
export function salaryAs(label: string, saved: string): string | null {
  const l = label.toLowerCase();
  if (!saved.trim()) return null;
  const m = /^\s*(?:\u20b9|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|l)?\s*(?:per annum|p\.?a\.?|\/ ?-|inr)?\s*$/i.exec(saved);
  const yearly = m ? Number(m[1]!.replace(/,/g, '')) * (m[2] ? 100_000 : 1) : null;
  if (/per month|monthly|\/ ?month|hourly|per hour/.test(l)) return null;
  if (/\b(usd|eur|euro|gbp|aed|sgd)\b|[$\u20ac\u00a3]/.test(l) && !/inr|\u20b9/.test(l)) return m ? null : saved;
  if (/\b(lakhs?|lacs?|lpa)\b/.test(l)) return yearly && yearly >= 10_000 ? String(Math.round(yearly / 1_000) / 100) : null;
  return saved;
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

/** "Other", "0 - Other", "My school is not listed": the entry for a school the list does not have. */
export const isOtherSchool = (option: string) =>
  /^\s*(0\s*-\s*)?(others?|other\s*[-(:/].*|other (school|university|college|institution)s?|((my|your|the) )?(school|university|college|institution) (is )?not (listed|in (the )?list).*|not listed.*)\s*$/i.test(option);

/** The box that asks for the name after "Other" was chosen. */
export const OTHER_SCHOOL_BOX = /\b(other|not listed|specify)\b.*\b(school|university|college|institution)\b|\b(school|university|college|institution)\b.*\b(other|not listed|specify)\b/i;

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
    const mine = e?.school || null;
    // A list drawn by the page may show only its first entries: it is searched
    // while filling, where "Other" is the last resort.
    if (mine && field.kind === 'combobox') return { action: 'fill', value: pickNamed(field.options, mine) ?? mine, why: 'school' };
    return pick('school', mine, (o) => (mine ? pickNamed(o, mine) ?? o.find(isOtherSchool) ?? null : null));
  }
  // "If other, please name your school": left for the filler when optional, since it only applies after choosing Other.
  if (field.required && field.kind !== 'file' && !field.options.length && OTHER_SCHOOL_BOX.test(l)) return pick('school', e?.school || null);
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

/** The option whose range holds `n`: "0-1 years", "5+", "Less than 1". Null when none or more than one fits. */
export function pickRange(options: string[], n: number, perUnit: (option: string) => number = () => 1): string | null {
  const hits = options.filter((o) => {
    const l = o.toLowerCase();
    const u = perUnit(l);
    const nums = (l.match(/\d+(\.\d+)?/g) ?? []).map((x) => Number(x) * u);
    if (/immediate|no notice|serving none/.test(l) && !nums.length) return n === 0;
    if (/^(none|no experience|fresher)/.test(l)) return n === 0;
    if (!nums.length) return false;
    if (/(less than|under|below|<)/.test(l)) return n < nums[0]!;
    if (/(more than|over|above|>)/.test(l)) return n > nums[0]!;
    if (/\+|or more|and above|at least/.test(l)) return n >= nums[0]!;
    if (/or less|up to|within/.test(l)) return n <= nums[0]!;
    return nums.length >= 2 ? n >= nums[0]! && n <= nums[1]! : n === nums[0]!;
  });
  if (hits.length <= 1) return hits[0] ?? null;
  // "0-1" and "1-3" both hold 1: an exact figure wins, else it is ambiguous.
  const exact = hits.filter((o) => (o.match(/\d+(\.\d+)?/g) ?? []).length === 1 && Number(o.match(/\d+(\.\d+)?/)![0]) * perUnit(o.toLowerCase()) === n);
  return exact.length === 1 ? exact[0]! : null;
}

const daysPer = (o: string) => (/month/.test(o) ? 30 : /week/.test(o) ? 7 : 1);

/** Schooling, age, notice period and current job, from the setup step. */
function detailsAnswer(field: FieldInfo, a: Applicant): Decision | undefined {
  const d = a.details;
  if (!d) return undefined;
  const l = field.label.toLowerCase().replace(/[*?:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (l.length > 90) return undefined;
  // "What is your official notice period / LWD" and "Notice period" ask the same.
  const q = l.replace(/^(please )?(mention|share|enter|provide|specify|state) /, '').replace(/^(what is|what's|what are) /, '').replace(/^(your|the) /, '').replace(/^official /, '')
    .replace(/ (in (inr|rupees)|with your current employer|if selected)$/, '').replace(/ \((in )?inr\)$/, '').trim();
  // Undefined when nothing is on file, so the older rules still get their turn.
  const put = (why: string, value: string | null | undefined, choose?: (o: string[]) => string | null, sensitive = false): Decision | undefined => {
    if (!value) return undefined;
    if (sensitive && !field.required) return { action: 'skip', why: `${why}, not required` };
    if (!field.options.length) return { action: 'fill', value, why };
    const opt = choose ? choose(field.options) : pickOption(field.options, value);
    if (opt) return { action: 'fill', value: opt, why };
    return field.required ? { action: 'stop', why: `None of the options fit your saved answer for "${field.label}"` } : { action: 'skip', why };
  };

  if (d.dob) {
    const age = ageOn(d.dob);
    if (/^(date of birth|birth ?date|dob|d\.o\.b\.?)\b/.test(l)) {
      const [y, m, day] = d.dob.split('-');
      const v = /dd ?[/.-] ?mm/.test(l) ? `${day}/${m}/${y}` : /mm ?[/.-] ?dd/.test(l) ? `${m}/${day}/${y}` : d.dob;
      return put('date of birth', v, undefined, true);
    }
    if (age != null && /^(your )?(current )?age( \(?in years\)?)?$/.test(l)) return put('age', String(age), (o) => pickRange(o, age), true);
    const min = /\b(?:at least|over|above|older than)\s+(?:the age of\s+)?(\d{2})\b(?! years of exp)/.exec(l) ?? /\b(\d{2}) years (?:of age|old) or (?:older|over|above)\b/.exec(l) ?? /\b(\d{2}) (?:years )?or older\b/.exec(l);
    if (age != null && min && /(\bage\b|years old|\bor older\b|older than|^(are you|i am) (at least|over|above) \d{2}( years)?$)/.test(l) && !/(experience|team|months)/.test(l)) {
      const ok = age >= Number(min[1]);
      if (field.kind === 'checkbox') return ok ? { action: 'check', why: 'age requirement' } : undefined;
      return put('age requirement', ok ? 'Yes' : 'No', (o) => pickYesNo(o, ok));
    }
  }
  const joinSoon = /^(how soon|when) (can|could|will|are|would) you (be )?(able to |available to )?(join|start)( us| work| working)?$/.test(q);
  if (d.noticeDays && (joinSoon || (/\bnotice period\b/.test(l) && !/(negotiable|buy ?out|serving|willing|can you)/.test(l) && (d.workStatus === 'fresher' || !/\blwd\b|last working/.test(l))))) {
    const n = Number(d.noticeDays);
    const bare = field.kind === 'number' || /in days|\(days\)/.test(l);
    return put('notice period', bare ? d.noticeDays : n === 0 ? 'Immediate' : `${n} days`, (o) => pickRange(o, n, daysPer));
  }
  const years = yearsOf(d);
  const fresh = d.workStatus === 'fresher';
  // A form that insists on a current job gets the true answer: there is none.
  const none = (why: string): Decision | undefined =>
    field.required && !field.options.length ? { action: 'fill', value: field.kind === 'number' ? '0' : 'Not applicable (fresher)', why } : field.required ? undefined : { action: 'skip', why };
  if (years && (/^(total |overall )?(years of |number of years of )?(total |overall |work |professional )*experience( \(?(in )?(years|yrs)\)?)?$/.test(q) || /^how many years of (total |overall |work |professional )*experience do you have( in total)?$/.test(q))) {
    return put('years of experience', years, (o) => pickRange(o, Number(years)));
  }
  if (/^(current|present|most recent|current or most recent|current\/most recent) (company|employer|organi[sz]ation)( name)?$/.test(q)) return fresh ? none('no current job') : put('current company', d.currentCompany);
  if (/^(current|present|most recent) (job )?(title|role|position|designation)$/.test(q)) return fresh ? none('no current job') : put('current title', d.currentTitle);
  if (/^(current|present) (annual )?(salary|ctc|compensation|pay)\b/.test(q)) return fresh ? none('no current salary') : put('current salary', d.currentSalary, undefined, true);
  if (fresh && /^are you (currently )?(a )?fresher$/.test(q)) return put('fresher', 'Yes', (o) => pickYesNo(o, true));
  if (/\bintern(ship)?s?\b/.test(l) && /^(do you have|have you)\b.*\b(internship|interned|completed|done|any)\b/.test(l) && !/\b(in|with|at|using) (?!the past|a company)\w+/.test(l)) {
    // The internship boxes are optional, so empty does not mean "no": ask.
    if (interned(d)) return put('internship', 'Yes', (o) => pickYesNo(o, true));
  }
  if (interned(d)) {
    if (/^internship (company|organi[sz]ation|employer)( name)?$/.test(l)) return put('internship company', d.internCompany);
    if (/^internship (role|title|position)$/.test(l)) return put('internship role', d.internRole);
    if (/^(internship duration|duration of internship|months of internship( experience)?)( \(?(in )?months\)?)?$/.test(l)) {
      return put('internship months', d.internMonths && (field.kind === 'number' || /in months|\(months\)|^months/.test(l) ? d.internMonths : `${d.internMonths} months`), (o) => pickRange(o, Number(d.internMonths)));
    }
  }
  if (/^(languages( (you )?(speak|spoken|known))?|which languages do you speak|what languages do you speak)$/.test(l)) return field.options.length ? undefined : put('languages', d.languages);
  if (/^(your )?github( (profile|link|url|username))*$/.test(l)) return put('GitHub', d.github);
  // "UG percentage", "PG college": the first degree and the one after it.
  const stage = /^(ug|under ?graduat(?:e|ion)|bachelor'?s?|graduation|pg|post ?graduat(?:e|ion)|master'?s?) (?:degree )?(college|university|institution|degree|course|percentage|%|marks|cgpa|score|year|year of passing|passing year)( name)?$/.exec(l);
  if (stage) {
    const e = a.education;
    const first = /^(ug|under|bach|grad)/.test(stage[1]!);
    const two = hasFirstDegree(d);
    const [school, degree, year, score] = first && two ? [d.ugSchool, d.ugDegree, d.ugYear, d.ugScore]
      : (first ? e?.level === 'bachelor' : two) ? [d.school, d.degree, d.eduEnd.slice(0, 4), d.cgpa] : ['', '', '', ''];
    const part = stage[2]!;
    return /year/.test(part) ? put(`${stage[1]} year`, year) : /college|university|institution/.test(part) ? put(`${stage[1]} college`, school, (o) => pickNamed(o, school) ?? o.find(isOtherSchool) ?? null)
      : /degree|course/.test(part) ? put(`${stage[1]} degree`, degree, (o) => pickNamed(o, degree)) : put(`${stage[1]} score`, score, () => null);
  }
  const cls = /\b(12th|xii|class 12|intermediate|hsc|higher secondary|10th|class 10|ssc|sslc|diploma|polytechnic)\b/.exec(l);
  // "10th/12th/Diploma percentage" names more than one: only the user can say which.
  const which = new Set((l.match(/\b(12th|xii|class 12|intermediate|hsc|higher secondary|10th|class 10|ssc|sslc|diploma|polytechnic)\b/g) ?? [])
    .map((w) => (/diploma|poly/.test(w) ? 'diploma' : /12|xii|inter|hsc|higher/.test(w) ? 'class 12' : 'class 10')));
  if (cls && which.size === 1 && l.length <= 60 && !/^(do|did|have|are|is) /.test(l)) {
    const level = [...which][0]!;
    const [name, score, year] = level === 'diploma' ? [d.diplomaSchool, d.diploma, d.diplomaYear]
      : level === 'class 12' ? [d.class12School, d.class12, d.class12Year] : [d.class10School, d.class10, d.class10Year];
    if (/year|passing|passed/.test(l)) return put(`${level} year`, year);
    if (/%|percent|marks|score/.test(l)) return put(`${level} score`, score, (o) => pickRange(o, Number(score)));
    if (/\b(branch|speciali[sz]ation|stream|discipline)\b/.test(l)) return level === 'diploma' ? put('diploma branch', d.diplomaBranch, (o) => pickNamed(o, d.diplomaBranch)) : undefined;
    if (/\b(school|college|institut(e|ion)|polytechnic)\b/.test(l)) return put(`${level} school`, name, (o) => pickNamed(o, name));
  }
  return undefined;
}

export function decide(field: FieldInfo, a: Applicant): Decision {
  const mine = userAnswer(field, a);
  if (mine) return mine;
  const edu = educationAnswer(field, a) ?? detailsAnswer(field, a);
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
      : pickOption(field.options, value)
        // A list of cities holds "Hyderabad", not the whole "city, state, country".
        ?? (why === 'location' ? field.options.find((o) => o.trim().toLowerCase() === a.city.trim().toLowerCase()) : undefined);
    if (opt) return { action: 'fill', value: opt, why };
    // The reason is printed in public logs: name the field, never the answer.
    return req ? { action: 'stop', why: `None of the options fit your saved answer for "${field.label}"` } : { action: 'skip', why };
  }
  if (field.kind === 'number') {
    // Number boxes refuse "\u20b912,00,000".
    const n = value.replace(/[\u20b9,\s]/g, '');
    if (/^\d+(\.\d+)?$/.test(n)) return { action: 'fill', value: n, why };
    return req ? { action: 'stop', why: `No honest answer on file for "${field.label}"` } : { action: 'skip', why };
  }
  return { action: 'fill', value, why };
}

/** Split "Ada Lovelace" into first and last, keeping multi-part surnames together. */
export function splitName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] ?? '', last: '' };
  return { first: parts[0]!, last: parts.slice(1).join(' ') };
}
