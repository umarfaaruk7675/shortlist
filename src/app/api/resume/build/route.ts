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
  // Replace the current default whatever its label; insert one if none exists.
  const row = { parsed_text: text, parsed: { skills: [...inventory.keys()], builder: data } };
  const { data: current } = await supabase
    .from('resumes').select('id').eq('user_id', user.id).eq('is_default', true).maybeSingle();
  const { error: resumeErr } = current
    ? await supabase.from('resumes').update(row).eq('id', current.id)
    : await supabase.from('resumes').upsert(
        { ...row, user_id: user.id, label: 'Default', storage_path: `inline:${user.id}`, is_default: true },
        { onConflict: 'user_id,label' }
      );
  if (resumeErr) {
    console.error('builder resume save failed', resumeErr.message);
    return NextResponse.json({ error: 'Could not save your resume' }, { status: 500 });
  }

  // Fill contact details the profile is missing; never overwrite what the
  // user entered during setup. Each write only lands while that column is
  // still empty, so a concurrent setup save wins.
  await supabase.from('profiles').upsert({ id: user.id }, { onConflict: 'id', ignoreDuplicates: true });
  const linkedin = /linkedin\.com\//i.test(data.linkedin)
    ? (data.linkedin.startsWith('http') ? data.linkedin : `https://${data.linkedin}`)
    : '';
  const fills: Array<[string, string]> = [
    ['full_name', data.fullName], ['phone', data.phone], ['linkedin_url', linkedin],
  ];
  for (const [col, value] of fills) {
    if (!value) continue;
    const { error } = await supabase.from('profiles').update({ [col]: value }).eq('id', user.id).is(col, null);
    if (error) console.error(`profile ${col} fill failed`, error.message);
  }

  await rescoreAfterResumeChange(createAdminClient(), user.id);

  return NextResponse.json({ ok: true, skillsDetected: inventory.size });
}
