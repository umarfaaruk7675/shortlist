import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { scoreUserSoon } from '@/lib/match/run';
import { parse, preferencesSchema } from '@/lib/validation';
import { rateLimit } from '@/lib/ratelimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const maxDuration = 60;

const bodySchema = preferencesSchema.extend({
  levels: z.array(z.enum(['internship', 'entry', 'mid', 'experienced'])).max(4).default([]),
  jobAlerts: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`prefs:${user.id}`, 60, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many saves. Try again shortly.' }, { status: 429 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 });
  }

  const parsed = parse(bodySchema, raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const p = parsed.data;

  // onboarded_at is deliberately not touched here: finishing setup is the only
  // thing that sets it, and editing filters later must not clear it.
  const row: Record<string, unknown> = {
    user_id: user.id,
    titles: p.titles,
    regions: p.regions,
    levels: p.levels,
    remote_only: p.remoteOnly,
    min_match_score: p.minMatchScore,
    daily_cap: p.dailyCap,
    auto_apply: p.autoApply,
    tailor: p.tailor,
    max_job_age_days: p.maxJobAgeDays,
    excluded_companies: p.excludedCompanies,
    updated_at: new Date().toISOString(),
  };
  let { error } = await supabase.from('user_preferences').upsert(
    p.jobAlerts === undefined ? row : { ...row, job_alerts: p.jobAlerts }
  );
  // Before migration 0013 the job_alerts column does not exist: save the rest.
  if (error && p.jobAlerts !== undefined && /job_alerts/.test(error.message)) {
    ({ error } = await supabase.from('user_preferences').upsert(row));
  }

  if (error) {
    console.error('preferences save failed', error.message);
    return NextResponse.json({ error: 'Could not save your filters' }, { status: 500 });
  }

  // Score right away so matches show up now, not at tomorrow's run.
  const scored = await scoreUserSoon(createAdminClient(), user.id);
  return NextResponse.json({ ok: true, matches: scored?.matches ?? null });
}
