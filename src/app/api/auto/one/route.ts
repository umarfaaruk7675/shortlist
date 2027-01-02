import { NextResponse, after, type NextRequest } from 'next/server';
import { getUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AUTO_APPLY_PROVIDERS } from '@/lib/match/run';
import { startWorkflow } from '@/lib/worker-start';
import { IN_BROWSER } from '@/lib/extension';
import { rateLimit } from '@/lib/ratelimit';

export const runtime = 'nodejs';

/**
 * Put one job the user picked in the apply queue. Automatic queueing leaves
 * out jobs with a missing skill or a lower score; here the user has seen the
 * job and its gaps and wants it anyway.
 */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const limit = await rateLimit(`auto-one:${user.id}`, 30, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Try again in a few minutes.' }, { status: 429 });

  const body = await request.json().catch(() => null) as { jobId?: unknown; browser?: unknown } | null;
  // Filled in the user's own browser: the worker never touches it, and auto apply need not be on.
  const browser = body?.browser === true;
  const jobId = typeof body?.jobId === 'string' ? body.jobId : '';
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(jobId)) return NextResponse.json({ error: 'Unknown job' }, { status: 400 });

  // Service role, so every read and write below names the signed-in user.
  const db = createAdminClient();
  const [{ data: job }, { data: resume }, { data: prefs }, { data: match }] = await Promise.all([
    db.from('jobs').select('id, provider, closed_at').eq('id', jobId).maybeSingle(),
    db.from('resumes').select('id').eq('user_id', user.id).eq('is_default', true).maybeSingle(),
    db.from('user_preferences').select('auto_apply').eq('user_id', user.id).maybeSingle(),
    db.from('matches').select('id').eq('user_id', user.id).eq('job_id', jobId).maybeSingle(),
  ]);
  if (!job || job.closed_at) return NextResponse.json({ error: 'This posting has closed.' }, { status: 404 });
  if (!AUTO_APPLY_PROVIDERS.has(String(job.provider))) return NextResponse.json({ error: 'We cannot fill this form yet. Apply on their site.' }, { status: 400 });
  if (!resume) return NextResponse.json({ error: 'Add your resume first.' }, { status: 400 });
  if (!browser && !prefs?.auto_apply) return NextResponse.json({ error: 'Turn on Auto apply in Profile first.' }, { status: 400 });

  // One application per job, ever: a duplicate is ignored, never sent twice.
  const { data: rows, error } = await db.from('applications')
    .upsert([{ user_id: user.id, job_id: jobId, match_id: match?.id ?? null, resume_id: resume.id, status: browser ? 'needs_human' as const : 'queued' as const, needs_human_reason: browser ? IN_BROWSER : null }], { onConflict: 'user_id,job_id', ignoreDuplicates: true })
    .select('id');
  if (error) {
    console.error('queue one failed', error.message);
    return NextResponse.json({ error: 'Could not add that job. Try again.' }, { status: 500 });
  }
  if (!rows?.length) {
    const { data: had } = browser ? await db.from('applications').select('id, status, submit_attempted_at').eq('user_id', user.id).eq('job_id', jobId).maybeSingle() : { data: null };
    if (had?.status === 'submitted') return NextResponse.json({ error: 'You already applied to this job.' }, { status: 409 });
    if (had?.submit_attempted_at) return NextResponse.json({ error: 'This one may already be with the employer. Open it from your Tracker after checking your email.' }, { status: 409 });
    if (had?.status === 'abandoned') {
      const { error: backErr } = await db.from('applications').update({ status: 'needs_human', needs_human_reason: IN_BROWSER, last_error: null }).eq('id', had.id).eq('user_id', user.id).eq('status', 'abandoned');
      if (backErr) return NextResponse.json({ error: 'Could not open that job. Try again.' }, { status: 500 });
    }
    if (had) return NextResponse.json({ ok: true, id: had.id });
    return NextResponse.json({ error: 'This job is already in your Tracker.' }, { status: 409 });
  }
  if (browser) return NextResponse.json({ ok: true, id: rows[0]!.id });
  after(() => startWorkflow('apply-worker.yml'));
  if (match) await db.from('matches').update({ status: 'queued' }).eq('id', match.id).eq('user_id', user.id);
  return NextResponse.json({ ok: true });
}
