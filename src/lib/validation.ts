import { z } from 'zod';

/**
 * Every value that crosses a trust boundary is parsed here before it reaches
 * the database or an LLM prompt. Parsing, not checking: the rest of the code
 * then works with a typed value it can rely on.
 */

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const resumeSchema = z.object({
  label: z.string().trim().min(1).max(80).default('Default'),
  // Long enough to be a résumé, short enough not to be an upload attack.
  text: z.string().trim().min(120, 'That looks too short to be a résumé').max(60_000),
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
