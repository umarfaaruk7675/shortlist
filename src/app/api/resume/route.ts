import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rescoreAfterResumeChange } from '@/lib/match/run';
import { parse, resumeSchema, preferencesSchema } from '@/lib/validation';
import { rateLimit } from '@/lib/ratelimit';
import { inventoryResume } from '@/lib/match/keywords';
import { z } from 'zod';

export const runtime = 'nodejs';
export const maxDuration = 60;

const bodySchema = z.object({
  resume: resumeSchema,
  // Optional: the Profile page saves only a resume, while setup and the
  // filters page save both. Leaving it out must not wipe existing filters.
  preferences: preferencesSchema.optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  // Keyed on the user, not the IP: the cost here is storage and scoring work
  // attributable to an account, and IP keying would punish shared networks.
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

  const parsed = parse(bodySchema, raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { resume, preferences } = parsed.data;
  const inventory = inventoryResume(resume.text);

  // Both writes go through the user-scoped client, so RLS is the thing
  // enforcing that these rows belong to this user — not the user_id we pass.
  const { error: resumeErr } = await supabase
    .from('resumes')
    .upsert(
      {
        user_id: user.id,
        label: resume.label,
        storage_path: `inline:${user.id}`,
        parsed_text: resume.text,
        parsed: { skills: [...inventory.keys()] },
        is_default: true,
      },
      { onConflict: 'user_id,label' }
    );

  if (resumeErr) {
    console.error('resume save failed', resumeErr.message);
    return NextResponse.json({ error: 'Could not save your resume' }, { status: 500 });
  }

  if (!preferences) {
    await rescoreAfterResumeChange(createAdminClient(), user.id);
    return NextResponse.json({
      ok: true,
      skillsDetected: inventory.size,
      message: `Saved. ${inventory.size} skills recognised in your resume — these are the only ones Shortlist may claim for you.`,
    });
  }

  const { error: prefErr } = await supabase
    .from('user_preferences')
    .upsert({
      user_id: user.id,
      titles: preferences.titles,
      regions: preferences.regions,
      remote_only: preferences.remoteOnly,
      min_match_score: preferences.minMatchScore,
      daily_cap: preferences.dailyCap,
      auto_apply: preferences.autoApply,
      tailor: preferences.tailor,
      max_job_age_days: preferences.maxJobAgeDays,
      excluded_companies: preferences.excludedCompanies,
      updated_at: new Date().toISOString(),
    });

  if (prefErr) {
    console.error('preferences save failed', prefErr.message);
    return NextResponse.json({ error: 'Resume saved, but filters did not' }, { status: 500 });
  }

  await rescoreAfterResumeChange(createAdminClient(), user.id);

  return NextResponse.json({
    ok: true,
    skillsDetected: inventory.size,
    message: `Saved. ${inventory.size} skills recognised in your resume — these are the only ones Shortlist may claim for you.`,
  });
}
