/**
 * The applicant as the form filler needs them, from what the user saved.
 * Used by the worker and by the browser extension's data route, so a form is
 * answered the same way wherever it is filled.
 */
import { splitName, type Applicant } from './answers';
import { educationFor, readDetails } from '../src/lib/form-details';
import { educationFacts } from '../src/lib/education';
import { countriesIn } from '../src/lib/geo';
import { resolveWork } from '../src/lib/work-auth';
import { resumeFileName } from '../src/lib/resume/file-name';
import { textToResumeData } from '../src/lib/resume/from-text';
import { resumeDataSchema, type ResumeData } from '../src/lib/resume/schema';

interface WorkAuth {
  countries?: { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis?: string }[];
  answers?: Record<string, string>;
  citizenship?: string[];
  details?: unknown;
  resumeFile?: string;
}

export interface ApplicantSource {
  /** A row of `profiles`. */
  profile: Record<string, unknown> | null;
  resume: { parsed: unknown; parsed_text: string };
  job: { country?: string | null; location?: string | null };
  email: string;
  given: Record<string, string>;
  saved: Record<string, string>;
}

export function buildApplicant({ profile, resume, job, email, given, saved }: ApplicantSource): { applicant: Applicant; builtResume: ResumeData | null; fileName: string } {
  const text = (k: string) => (typeof profile?.[k] === 'string' ? profile[k] as string : '');
  const wa = (profile?.work_auth ?? {}) as WorkAuth;
  const fullName = text('full_name');
  const name = splitName(fullName);
  const jobCountry = job.country && countriesIn(job.country).size ? [...countriesIn(job.country)][0]! : [...countriesIn(job.location ?? null)][0] ?? null;
  const built = resumeDataSchema.safeParse((resume.parsed as { builder?: unknown } | null)?.builder);
  const details = readDetails(wa.details);
  const applicant: Applicant = {
    firstName: name.first, lastName: name.last, fullName,
    email, phone: text('phone'),
    city: text('city'), state: text('state'), country: text('country'),
    postalCode: text('postal_code'), addressLine: text('address_line'),
    linkedinUrl: text('linkedin_url'), websiteUrl: details.portfolio || text('website_url'),
    expectedSalary: text('expected_salary'),
    workCountries: (wa.countries ?? []).map((c) => resolveWork(c, wa.citizenship ?? [])), answers: wa.answers ?? {}, jobCountry,
    citizenship: wa.citizenship ?? [], given, saved,
    details,
    education: educationFor(details, educationFacts(
      (built.success ? built.data : textToResumeData(resume.parsed_text, { email, fullName })).education
    )),
  };
  return { applicant, builtResume: built.success ? built.data : null, fileName: resumeFileName(fullName, wa.resumeFile) };
}
