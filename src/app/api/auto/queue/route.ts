import { NextResponse, after } from 'next/server';
import { getUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { queueNow } from '@/lib/match/run';
import { startWorkflow } from '@/lib/worker-start';
import { rateLimit } from '@/lib/ratelimit';

export const runtime = 'nodejs';

/** Put the user's eligible matches in the apply queue right away. */
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const limit = await rateLimit(`auto-queue:${user.id}`, 20, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Try again in a few minutes.' }, { status: 429 });
  const r = await queueNow(createAdminClient(), user.id);
  if (r.reason) return NextResponse.json({ error: r.reason }, { status: 400 });
  if (r.queued) after(() => startWorkflow('apply-worker.yml'));
  return NextResponse.json({ ok: true, queued: r.queued });
}
