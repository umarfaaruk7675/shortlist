import { NextResponse } from 'next/server';
import { getUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { queueNow } from '@/lib/match/run';
import { rateLimit } from '@/lib/ratelimit';

export const runtime = 'nodejs';

/**
 * Queue the user's matches, then start the apply worker on GitHub Actions now
 * instead of at its next scheduled slot. Needs GITHUB_DISPATCH_TOKEN (a token
 * allowed to run this repository's workflows) and GITHUB_REPO ("owner/name").
 */
export async function POST() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) return NextResponse.json({ error: 'Running on demand is not set up yet.' }, { status: 503 });

  // The worker serves everyone, so one start per user every 20 minutes.
  const limit = await rateLimit(`auto-run:${user.id}`, 1, 1200);
  if (!limit.allowed) return NextResponse.json({ error: 'Auto apply was started a few minutes ago. It takes 5 to 10 minutes; check the Tracker.' }, { status: 429 });

  const q = await queueNow(createAdminClient(), user.id);
  if (q.reason) return NextResponse.json({ error: q.reason }, { status: 400 });

  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/apply-worker.yml/dispatches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'shortliz' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (res.status !== 204) {
    console.error('worker dispatch failed', res.status, (await res.text()).slice(0, 200));
    return NextResponse.json({ error: 'Could not start auto apply right now.' }, { status: 502 });
  }
  return NextResponse.json({ ok: true, queued: q.queued });
}
