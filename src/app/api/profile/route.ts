import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { rateLimit } from '@/lib/ratelimit';
import { resolveWork } from '@/lib/work-auth';
import { formDetailsSchema } from '@/lib/form-details';
import { onboardingSchema } from '@/lib/validation';
import { cleanFileName, resumeFileName } from '@/lib/resume/file-name';

export const runtime = 'nodejs';

const f = onboardingSchema.shape;
/** One part of Profile at a time, so saving one never touches another. */
const bodySchema = z.discriminatedUnion('section', [
  z.object({
    section: z.literal('contact'),
    fullName: z.string().trim().min(1, 'Enter your name').max(120),
    phone: f.phone, addressLine: f.addressLine, city: f.city, state: f.state,
    postalCode: f.postalCode, country: f.country, expectedSalary: f.expectedSalary, linkedinUrl: f.linkedinUrl,
  }),
  z.object({ section: z.literal('work'), citizenship: f.citizenship, workCountries: f.workCountries, answers: f.answers }),
  z.object({ section: z.literal('details'), details: formDetailsSchema }),
  z.object({ section: z.literal('file'), name: z.string().max(120) }),
]);

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const limit = await rateLimit(`profile:${user.id}`, 60, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many saves. Try again shortly.' }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? 'Check what you entered.', field: issue?.path.at(-1) ?? null }, { status: 400 });
  }
  const d = parsed.data;

  let patch: Record<string, unknown>;
  let fileName: string | undefined;
  if (d.section === 'contact') {
    patch = {
      full_name: d.fullName, phone: d.phone || null, address_line: d.addressLine || null,
      city: d.city || null, state: d.state || null, postal_code: d.postalCode || null, country: d.country || null,
      location: [d.city, d.state, d.country].filter(Boolean).join(', ') || null,
      expected_salary: d.expectedSalary || null, linkedin_url: d.linkedinUrl || null,
    };
  } else {
    const { data: row, error } = await supabase.from('profiles').select('full_name, work_auth').eq('id', user.id).maybeSingle();
    if (error || !row) return NextResponse.json({ error: 'Could not read your profile. Try again.' }, { status: 500 });
    const kept = (row.work_auth ?? {}) as Record<string, unknown>;
    if (d.section === 'file') fileName = resumeFileName(row.full_name, d.name);
    patch = {
      work_auth:
        d.section === 'work' ? { ...kept, citizenship: d.citizenship, countries: d.workCountries.map((c) => resolveWork(c, d.citizenship)), answers: d.answers }
        : d.section === 'details' ? { ...kept, details: d.details }
        : { ...kept, resumeFile: cleanFileName(d.name) },
    };
  }

  // The user's own client: row level security keeps this to their row.
  const { data: saved, error } = await supabase.from('profiles').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', user.id).select('id');
  if (error || !saved?.length) {
    if (error) console.error('profile update failed', error.message);
    return NextResponse.json({ error: 'Could not save that. Try again.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, fileName });
}
