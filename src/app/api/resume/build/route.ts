import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rescoreAfterResumeChange } from '@/lib/match/run';
import { rateLimit } from '@/lib/ratelimit';
import { inventoryResume } from '@/lib/match/keywords';
import { compact, resumeDataSchema, resumeToText } from '@/lib/resume/schema';
import { parse } from '@/lib/validation';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Saves a resume made in the builder. The structured draft is kept in
 * resumes.parsed.builder so the builder can reopen it and the worker can upload
 * the same PDF the user saw; the plain text beside it is what scoring and
 * tailoring read. It replaces the user's default resume.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`resume:${user.id}`, 20, 3600);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many saves in the last hour. Try again shortly.' },
      { status: 429, headers: { 'retry-after': String(Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000)) } }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 });
  }

  const parsed = parse(resumeDataSchema, raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const data = compact(parsed.data);
  const text = resumeToText(data);
  if (text.length < 120) {
    return NextResponse.json(
      { error: 'Add a little more, such as a summary, a role or your skills, before saving.' },
      { status: 400 }
    );
  }
  const inventory = inventoryResume(text);

  // User-scoped client: RLS decides that this row belongs to this user.
  const { error: resumeErr } = await supabase.from('resumes').upsert(
    {
      user_id: user.id,
      label: 'Default',
      storage_path: `inline:${user.id}`,
      parsed_text: text,
      parsed: { skills: [...inventory.keys()], builder: data },
      is_default: true,
    },
    { onConflict: 'user_id,label' }
  );
  if (resumeErr) {
    console.error('builder resume save failed', resumeErr.message);
    return NextResponse.json({ error: 'Could not save your resume' }, { status: 500 });
  }

  // Fill contact details the profile is missing; never overwrite what the
  // user already entered during setup.
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, phone, linkedin_url')
    .eq('id', user.id)
    .maybeSingle();
  const fill: Record<string, string> = {};
  if (!profile?.full_name && data.fullName) fill.full_name = data.fullName;
  if (!profile?.phone && data.phone) fill.phone = data.phone;
  if (!profile?.linkedin_url && /linkedin\.com\//i.test(data.linkedin)) {
    fill.linkedin_url = data.linkedin.startsWith('http') ? data.linkedin : `https://${data.linkedin}`;
  }
  if (Object.keys(fill).length) {
    const { error } = await supabase
      .from('profiles')
      .upsert({ id: user.id, ...fill, updated_at: new Date().toISOString() });
    if (error) console.error('profile fill failed', error.message);
  }

  await rescoreAfterResumeChange(createAdminClient(), user.id);

  return NextResponse.json({ ok: true, skillsDetected: inventory.size });
}
