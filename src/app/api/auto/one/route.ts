import { NextResponse, type NextRequest } from 'next/server';
import { getUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AUTO_APPLY_PROVIDERS } from '@/lib/match/run';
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

  const body = await request.json().catch(() => null) as { jobId?: unknown } | null;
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
  if (!prefs?.auto_apply) return NextResponse.json({ error: 'Turn on Auto apply in Profile first.' }, { status: 400 });

  // One application per job, ever: a duplicate is ignored, never sent twice.
  const { data: rows, error } = await db.from('applications')
    .upsert([{ user_id: user.id, job_id: jobId, match_id: match?.id ?? null, resume_id: resume.id, status: 'queued' as const }], { onConflict: 'user_id,job_id', ignoreDuplicates: true })
    .select('id');
  if (error) {
    console.error('queue one failed', error.message);
    return NextResponse.json({ error: 'Could not add that job. Try again.' }, { status: 500 });
  }
  if (!rows?.length) return NextResponse.json({ error: 'This job is already in your Tracker.' }, { status: 409 });
  if (match) await db.from('matches').update({ status: 'queued' }).eq('id', match.id).eq('user_id', user.id);
  return NextResponse.json({ ok: true });
}
