import { createHash, randomInt } from 'crypto';
import { z } from 'zod';

/** Webmail and other addresses that prove nothing about who an employer is. */
const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.in', 'yahoo.co.in', 'outlook.com', 'hotmail.com', 'live.com',
  'msn.com', 'rediffmail.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'zoho.com',
  'zohomail.in', 'gmx.com', 'mail.com', 'yandex.com', 'tutanota.com',
]);

/** Charging candidates is the clearest sign of a fake job. */
const FEE_WORDS = /\b(registration|processing|training|security|joining|interview|onboarding|kit)\s*(fee|fees|charges?|amount|deposit)\b|\bpay\s*(rs\.?|inr|₹)\s*\d|\brefundable\b/i;

export const postSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  companyWebsite: z.string().trim().min(4).max(200),
  title: z.string().trim().min(3).max(140),
  location: z.string().trim().min(2).max(160),
  workMode: z.enum(['onsite', 'hybrid', 'remote']).default('onsite'),
  minYears: z.number().int().min(0).max(30).default(0),
  maxYears: z.number().int().min(0).max(40).nullable().optional(),
  salary: z.string().trim().max(80).optional().or(z.literal('')),
  employmentType: z.enum(['Full time', 'Internship', 'Part time', 'Contract']).default('Full time'),
  description: z.string().trim().min(80, 'Describe the role in a few lines (at least 80 characters).').max(8000),
  applyEmail: z.string().trim().email().max(200).optional().or(z.literal('')),
  applyUrl: z.string().trim().url().max(400).optional().or(z.literal('')),
  hrName: z.string().trim().min(2).max(100),
  hrEmail: z.string().trim().email().max(200),
});
export type PostInput = z.infer<typeof postSchema>;

export function hostOf(site: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(site) ? site : `https://${site}`);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return null; }
}

/** Same organisation: equal domains, or one a subdomain of the other. */
export function sameDomain(a: string, b: string): boolean {
  const x = a.toLowerCase(), y = b.toLowerCase();
  return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`);
}

/** Why a post cannot be accepted, or null when it can. */
export function postProblem(p: PostInput): string | null {
  const domain = hostOf(p.companyWebsite);
  if (!domain || !domain.includes('.')) return 'Enter your company website, like acme.com.';
  const hrDomain = p.hrEmail.split('@')[1]!.toLowerCase();
  if (FREE_MAIL.has(hrDomain)) return 'Use your work email at the company, not a personal Gmail or Yahoo address.';
  if (!sameDomain(hrDomain, domain)) return `Your email must be at ${domain}, the company website you entered.`;
  if (!p.applyEmail && !p.applyUrl) return 'Add an email or a link where candidates apply.';
  if (p.applyEmail && !sameDomain(p.applyEmail.split('@')[1]!, domain)) return `The apply email must also be at ${domain}.`;
  if (p.applyUrl && !/^https:\/\//i.test(p.applyUrl)) return 'The apply link must start with https://';
  if (p.maxYears != null && p.maxYears < p.minYears) return 'Maximum experience cannot be below the minimum.';
  if (FEE_WORDS.test(`${p.title}\n${p.description}\n${p.salary ?? ''}`)) return 'Jobs that charge candidates any fee are not allowed on Shortliz.';
  return null;
}

export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashCode(postId: string, code: string): string {
  const pepper = process.env.OTP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'shortliz';
  return createHash('sha256').update(`${postId}:${code}:${pepper}`).digest('hex');
}

/** The description candidates read, with the facts from the form on top. */
export function composeDescription(p: PostInput): string {
  const exp = p.maxYears != null ? `${p.minYears} to ${p.maxYears} years` : p.minYears === 0 ? 'Freshers welcome (0 years)' : `${p.minYears}+ years`;
  const lines = [
    `Company: ${p.companyName}`,
    `Location: ${p.location} (${p.workMode})`,
    `Experience: ${exp}`,
    `Type: ${p.employmentType}`,
    p.salary ? `Salary: ${p.salary}` : '',
    '',
    p.description,
    '',
    p.applyEmail ? `How to apply: email your resume to ${p.applyEmail}` : `How to apply: ${p.applyUrl}`,
    `Posted by ${p.hrName}, verified with a ${hostOf(p.companyWebsite)} work email.`,
  ];
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n').trim();
}
