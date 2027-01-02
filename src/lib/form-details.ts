/**
 * What application forms ask that a resume often leaves out: schooling, date
 * of birth, notice period, current job. Asked once in setup, stored with the
 * profile, and used by the apply worker. Everything is optional.
 */
import { z } from 'zod';
import { educationFacts, levelOf, type EducationFacts } from './education';
import { textToResumeData } from './resume/from-text';
import type { ResumeData } from './resume/schema';

const text = (max: number) => z.string().trim().max(max).default('');
const matching = (re: RegExp, message: string) => z.string().trim().max(20).refine((v) => v === '' || re.test(v), message).default('');
const month = (what: string) => matching(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/, `Pick the ${what} month and year`);
const number = (max: number, what: string) =>
  matching(/^\d{1,2}(\.\d{1,2})?$|^100$/, `${what} should be a number`).refine((v) => v === '' || Number(v) <= max, `${what} looks too high`);
const link = (what: string) => z.string().trim().max(300).refine((v) => v === '' || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), `${what} should start with https://`).default('');

export const formDetailsSchema = z.object({
  school: text(160),
  degree: text(120),
  discipline: text(120),
  eduStart: month('start'),
  eduEnd: month('end'),
  cgpa: text(20),
  /** The first degree, for someone whose highest is a master's or above. */
  ugSchool: text(160),
  ugDegree: text(120),
  ugYear: matching(/^(19|20)\d{2}$/, 'Year should be like 2022'),
  ugScore: text(20),
  /** What followed class 10. */
  after10: z.enum(['', 'intermediate', 'diploma', 'both']).default(''),
  diplomaSchool: text(160),
  diplomaBranch: text(120),
  diploma: number(100, 'Diploma score'),
  diplomaYear: matching(/^(19|20)\d{2}$/, 'Diploma year should be like 2021'),
  class12School: text(160),
  class12: number(100, 'Class 12 score'),
  class12Year: matching(/^(19|20)\d{2}$/, 'Class 12 year should be like 2020'),
  class10School: text(160),
  class10: number(100, 'Class 10 score'),
  class10Year: matching(/^(19|20)\d{2}$/, 'Class 10 year should be like 2018'),
  dob: matching(/^(19|20)\d{2}-\d{2}-\d{2}$/, 'Pick your date of birth'),
  workStatus: z.enum(['', 'fresher', 'working']).default(''),
  internCompany: text(120),
  internRole: text(120),
  internMonths: number(60, 'Internship months'),
  experienceYears: number(60, 'Years of experience'),
  currentCompany: text(120),
  currentTitle: text(120),
  currentSalary: text(40),
  noticeDays: matching(/^(0|7|15|30|45|60|90)$/, 'Pick a notice period'),
  languages: text(200),
  github: link('GitHub link'),
  portfolio: link('Portfolio link'),
});

export type FormDetails = z.infer<typeof formDetailsSchema>;
export const emptyDetails = (): FormDetails => formDetailsSchema.parse({});

/** Stored details, tolerating anything saved by an older version. */
export function readDetails(raw: unknown): FormDetails {
  const out = emptyDetails();
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(out) as (keyof FormDetails)[]) {
      const v = formDetailsSchema.shape[k].safeParse((raw as Record<string, unknown>)[k]);
      if (v.success) out[k] = v.data as never;
    }
  }
  return out;
}

const ym = (y: number | null, m: number | null) => (y && m ? `${y}-${String(m).padStart(2, '0')}` : '');

/** What the resume already says, so the user only fills the gaps. */
export function detailsFromResume(resume: ResumeData | string): Partial<FormDetails> {
  const d = typeof resume === 'string' ? textToResumeData(resume) : resume;
  const e = educationFacts(d.education);
  const job = d.experience[0];
  const isIntern = (x: { role: string }) => /\b(intern|internship|trainee|apprentice)\b/i.test(x.role);
  const found = d.experience.find(isIntern);
  // "ML Intern, Zeta" on one line comes back as a role with no company.
  const [role, ...rest] = (found?.role ?? '').split(/\s*,\s*/);
  const intern = found && (found.company || !rest.length ? found : { role, company: rest.join(', ') });
  const onlyInterned = d.experience.length > 0 && d.experience.every(isIntern);
  const isCurrent = !!job && !isIntern(job) && /present|current|now/i.test(job.end ?? '');
  const out: Partial<FormDetails> = {
    school: e?.school, degree: e?.degree, discipline: e?.discipline,
    eduStart: e ? ym(e.startYear, e.startMonth) : '', eduEnd: e ? ym(e.endYear, e.endMonth) : '',
    cgpa: e?.score.replace(/^[a-z :-]+/i, ''),
    workStatus: onlyInterned ? 'fresher' : isCurrent ? 'working' : '',
    internCompany: onlyInterned ? intern?.company : '', internRole: onlyInterned ? intern?.role : '',
    currentCompany: isCurrent ? job.company : '', currentTitle: isCurrent ? job.role : '',
    languages: d.languages, github: d.github, portfolio: d.website,
  };
  // Only offer values the form would accept as they are.
  return Object.fromEntries((Object.entries(out) as [keyof FormDetails, string | undefined][])
    .filter(([k, v]) => v && formDetailsSchema.shape[k].safeParse(v).success));
}

/** Education for a form: what the user confirmed wins over what we read. */
export function educationFor(d: FormDetails, fromResume: EducationFacts | null): EducationFacts | null {
  if (!d.school && !d.degree) return fromResume;
  const own = educationFacts([{ school: d.school, degree: d.degree, score: d.cgpa }])!;
  const [sy, sm] = d.eduStart.split('-').map(Number);
  const [ey, em] = d.eduEnd.split('-').map(Number);
  return { ...own, discipline: d.discipline || own.discipline, startYear: sy || null, startMonth: sm || null, endYear: ey || null, endMonth: em || null };
}

/** Full-time experience to state on a form. An internship is not counted as a job. */
export function yearsOf(d: FormDetails): string {
  return d.workStatus === 'fresher' ? '0' : d.experienceYears;
}

/** A fresher who told us about an internship. */
export function interned(d: FormDetails): boolean {
  return d.workStatus === 'fresher' && !!(d.internCompany || d.internRole || d.internMonths);
}

/** What followed class 10, worked out for details saved before we asked. */
export function after10Of(d: FormDetails): FormDetails['after10'] {
  if (d.after10) return d.after10;
  const inter = !!(d.class12School || d.class12 || d.class12Year);
  const dip = !!(d.diplomaSchool || d.diplomaBranch || d.diploma || d.diplomaYear);
  return inter && dip ? 'both' : inter ? 'intermediate' : dip ? 'diploma' : '';
}

/** A master's, MBA or doctorate has a first degree before it. */
export function hasFirstDegree(d: FormDetails): boolean {
  return ['master', 'mba', 'phd'].includes(levelOf(d.degree) ?? '');
}

/** Whole years since the date of birth. */
export function ageOn(dob: string, now = new Date()): number | null {
  const [y, m, d] = dob.split('-').map(Number);
  if (!y || !m || !d) return null;
  const had = now.getMonth() + 1 > m || (now.getMonth() + 1 === m && now.getDate() >= d);
  const age = now.getFullYear() - y - (had ? 0 : 1);
  return age >= 0 && age < 120 ? age : null;
}

/** Keep what the user entered; use the resume only where nothing is set. */
export function fillGaps(current: FormDetails, found: Partial<FormDetails>): FormDetails {
  const out = { ...current };
  // Education is one record: never mix a school from one with dates from another.
  const edu: (keyof FormDetails)[] = ['school', 'degree', 'discipline', 'eduStart', 'eduEnd', 'cgpa'];
  const hasEdu = edu.some((k) => current[k]);
  const work: (keyof FormDetails)[] = ['workStatus', 'internCompany', 'internRole', 'currentCompany', 'currentTitle'];
  const hasWork = work.some((k) => current[k]);
  for (const [k, v] of Object.entries(found) as [keyof FormDetails, string][]) {
    if (!out[k] && !(hasEdu && edu.includes(k)) && !(hasWork && work.includes(k))) out[k] = v as never;
  }
  return out;
}
