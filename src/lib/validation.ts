import { z } from 'zod';
import { formDetailsSchema } from './form-details';

/**
 * Every value that crosses a trust boundary is parsed here before it reaches
 * the database or an LLM prompt. Parsing, not checking: the rest of the code
 * then works with a typed value it can rely on.
 */

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const resumeSchema = z.object({
  label: z.string().trim().min(1).max(80).default('Default'),
  // Long enough to be a resume, short enough not to be an upload attack.
  text: z.string().trim().min(120, 'That looks too short to be a resume').max(60_000),
});

export const preferencesSchema = z.object({
  titles: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  regions: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  remoteOnly: z.boolean().default(false),
  minMatchScore: z.number().int().min(0).max(100).default(80),
  dailyCap: z.number().int().min(0).max(200).default(20),
  autoApply: z.boolean().default(false),
  tailor: z.enum(['off', 'reword']).default('reword'),
  maxJobAgeDays: z.number().int().min(1).max(60).default(7),
  excludedCompanies: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  location: z.string().trim().max(120).optional(),
  country: z.string().trim().max(60).optional(),
  linkedinUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
  websiteUrl: z.string().trim().url().max(300).optional().or(z.literal('')),
});

export const uuidSchema = z.string().uuid();

/** Parse and return a typed error payload instead of throwing into a route. */
export function parse<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown
): { ok: true; data: z.infer<T> } | { ok: false; error: string } {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const first = result.error.issues[0];
  return { ok: false, error: first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'invalid input' };
}

/**
 * Onboarding collects, once, the answers every application form asks for.
 * Each country the user will work in carries its own authorisation answers,
 * because "authorised in India" says nothing about Germany.
 */
export const workCountrySchema = z.object({
  country: z.string().trim().min(1).max(60),
  authorized: z.boolean().nullable().default(null),
  needsSponsorship: z.boolean().nullable().default(null),
  basis: z.string().trim().max(60).default(''),
});

export const onboardingSchema = z.object({
  resumeText: z.string().trim().max(60_000).optional(),
  fullName: z.string().trim().max(120).default(''),
  phone: z.string().trim().max(40).default(''),
  addressLine: z.string().trim().max(160).default(''),
  city: z.string().trim().max(80).default(''),
  state: z.string().trim().max(80).default(''),
  postalCode: z.string().trim().max(24).default(''),
  country: z.string().trim().max(60).default(''),
  expectedSalary: z.string().trim().max(40).default(''),
  linkedinUrl: z.string().trim().max(300).default('')
    .refine((v) => v === '' || /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(v), 'Use your full LinkedIn profile link'),
  citizenship: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  workCountries: z.array(workCountrySchema).max(10).default([]),
  // Free-form yes/no/prefer-not answers to the questions boards keep asking.
  answers: z.record(z.string().max(40), z.string().max(40)).default({}),
  details: formDetailsSchema.optional(),
  titles: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  levels: z.array(z.enum(['internship', 'entry', 'mid', 'experienced'])).max(4).default([]),
  remoteOnly: z.boolean().default(false),
});
