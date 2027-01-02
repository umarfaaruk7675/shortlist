import { NextResponse } from 'next/server';
import { getUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { queueNow } from '@/lib/match/run';
import { startWorkflow } from '@/lib/worker-start';
import { rateLimit } from '@/lib/ratelimit';

export const runtime = 'nodejs';

/**
 * Queue the user's matches, then start the apply worker on GitHub Actions now
 * instead of at its next scheduled slot. Needs GITHUB_DISPATCH_TOKEN (see
 * lib/worker-start).
 */
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!process.env.GITHUB_DISPATCH_TOKEN) return NextResponse.json({ error: 'Running on demand is not set up yet.' }, { status: 503 });

  // The worker serves everyone, so one start per user every 20 minutes.
  const limit = await rateLimit(`auto-run:${user.id}`, 1, 1200);
  if (!limit.allowed) return NextResponse.json({ error: 'Auto apply was started a few minutes ago. It takes 5 to 10 minutes; check the Tracker.' }, { status: 429 });

  const q = await queueNow(createAdminClient(), user.id);
  if (q.reason) return NextResponse.json({ error: q.reason }, { status: 400 });

  if (!(await startWorkflow('apply-worker.yml'))) return NextResponse.json({ error: 'Could not start auto apply right now.' }, { status: 502 });
  return NextResponse.json({ ok: true, queued: q.queued });
}
