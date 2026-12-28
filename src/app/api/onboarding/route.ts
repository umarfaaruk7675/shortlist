import { NextResponse, type NextRequest } from 'next/server';
import { saveDefaultResume } from '@/lib/resume/save';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { resolveWork } from '@/lib/work-auth';
import { scoreUserSoon } from '@/lib/match/run';
import { parse, onboardingSchema } from '@/lib/validation';
import { rateLimit } from '@/lib/ratelimit';
import { inventoryResume } from '@/lib/match/keywords';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Setup writes three rows: the profile (who you are and where), the resume
 * (what you can claim), and the preferences (what to look for). It stamps
 * onboarded_at last, so a run that dies halfway is retried rather than
 * leaving a half-set-up account that never sees the wizard again.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`onboard:${user.id}`, 30, 3600);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many saves. Try again shortly.' }, { status: 429 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 });
  }

  const parsed = parse(onboardingSchema, raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const d = parsed.data;

  // A page opened before this step existed sends no details: keep what is saved.
  let details: unknown = d.details;
  if (!details) {
    const { data: old, error } = await supabase.from('profiles').select('work_auth').eq('id', user.id).maybeSingle();
    if (error) return NextResponse.json({ error: 'Could not save your details' }, { status: 500 });
    details = (old?.work_auth as { details?: unknown } | null)?.details ?? {};
  }

  const placeParts = [d.city, d.state, d.country].filter(Boolean);

  const { error: profileErr } = await supabase.from('profiles').upsert({
    id: user.id,
    full_name: d.fullName || null,
    email: user.email ?? null,
    phone: d.phone || null,
    address_line: d.addressLine || null,
    city: d.city || null,
    state: d.state || null,
    postal_code: d.postalCode || null,
    country: d.country || null,
    location: placeParts.length ? placeParts.join(', ') : null,
    expected_salary: d.expectedSalary || null,
    linkedin_url: d.linkedinUrl || null,
    work_auth: { citizenship: d.citizenship, countries: d.workCountries.map((c) => resolveWork(c, d.citizenship)), answers: d.answers, details },
    updated_at: new Date().toISOString(),
  });

  if (profileErr) {
    console.error('profile save failed', profileErr.message);
    return NextResponse.json({ error: 'Could not save your details' }, { status: 500 });
  }

  // The resume is optional at this point: someone can set up their details
  // first and upload later. Only write it when there is something to write.
  let skills = 0;
  if (d.resumeText && d.resumeText.length >= 120) {
    const inventory = inventoryResume(d.resumeText);
    skills = inventory.size;
    const { error } = await saveDefaultResume(supabase, user.id, {
      parsed_text: d.resumeText,
      parsed: { skills: [...inventory.keys()] },
    });
    if (error) {
      console.error('resume save failed', error.message);
      return NextResponse.json({ error: 'Details saved, but the resume did not' }, { status: 500 });
    }
  }

  // Regions double as the place filter: whichever countries they will work in.
  const regions = d.workCountries.map((c) => c.country).filter(Boolean).slice(0, 12);

  const { error: prefErr } = await supabase.from('user_preferences').upsert({
    user_id: user.id,
    titles: d.titles,
    regions,
    levels: d.levels,
    remote_only: d.remoteOnly,
    onboarded_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  if (prefErr) {
    console.error('preferences save failed', prefErr.message);
    return NextResponse.json({ error: 'Details saved, but your targets did not' }, { status: 500 });
  }

  // Score right away so matches show up now, not at tomorrow's run.
  const scored = await scoreUserSoon(createAdminClient(), user.id);
  return NextResponse.json({ ok: true, matches: scored?.matches ?? null, skills });
}
