import { NextResponse, after, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { startWorkflow } from '@/lib/worker-start';
import { rateLimit } from '@/lib/ratelimit';
import { parse } from '@/lib/validation';
import { checkAnswer, type PendingQuestion } from '@/lib/form-answers';

export const runtime = 'nodejs';

const bodySchema = z.object({
  applicationId: z.string().uuid(),
  answers: z.array(z.object({
    key: z.string().min(1).max(300),
    value: z.union([z.string().max(4000), z.array(z.string().max(600)).max(60)]),
    reuse: z.boolean().default(false),
  })).min(1).max(40),
});

const MAX_SAVED = 500;

/**
 * The user answers what an application was stopped on. Every reply is checked
 * against the question the form really asked, then the application goes back in
 * the queue. Users cannot write these columns themselves (migration 0019), so
 * the writes use the service role after ownership is proven with their client.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`answers:${user.id}`, 60, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many saves. Try again shortly.' }, { status: 429 });

  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 }); }
  const parsed = parse(bodySchema, raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { applicationId, answers } = parsed.data;

  const { data: app, error: readErr } = await supabase
    .from('applications')
    .select('id, status, submitted_at, pending_questions, user_answers')
    .eq('id', applicationId).eq('user_id', user.id).maybeSingle();
  if (readErr) {
    console.error('answers read failed', readErr.message);
    return NextResponse.json({ error: 'Could not load that application' }, { status: 500 });
  }
  const questions = (app?.pending_questions ?? []) as PendingQuestion[];
  // No open questions means it stopped for another reason, possibly after the
  // form was sent. Queueing that again could apply twice.
  if (!app || app.status !== 'needs_human' || app.submitted_at || !questions.length) {
    return NextResponse.json({ error: 'This application is not waiting for answers' }, { status: 409 });
  }

  const byKey = new Map(answers.map((a) => [a.key, a]));
  const given: Record<string, string> = { ...(app.user_answers as Record<string, string>) };
  const reuse: Array<{ user_id: string; question_key: string; question: string; answer: string; updated_at: string }> = [];
  const now = new Date().toISOString();
  for (const q of questions) {
    const a = byKey.get(q.key);
    const value = a ? checkAnswer(q, a.value) : null;
    if (!value) return NextResponse.json({ error: `Answer this one first: ${q.label.slice(0, 120)}` }, { status: 400 });
    given[q.key] = value;
    if (a!.reuse && !q.personal) reuse.push({ user_id: user.id, question_key: q.key, question: q.label.slice(0, 600), answer: value, updated_at: now });
  }

  const admin = createAdminClient();
  if (reuse.length) {
    const { count } = await admin.from('saved_answers').select('question_key', { count: 'exact', head: true }).eq('user_id', user.id);
    if ((count ?? 0) + reuse.length <= MAX_SAVED) {
      const { error } = await admin.from('saved_answers').upsert(reuse, { onConflict: 'user_id,question_key' });
      if (error) console.error('saving reusable answers failed', error.message);
    }
  }

  const { data: moved, error } = await admin
    .from('applications')
    .update({ user_answers: given, pending_questions: [], status: 'queued', needs_human_reason: null, last_error: null, attempts: 0 })
    .eq('id', app.id).eq('user_id', user.id).eq('status', 'needs_human').is('submitted_at', null)
    .select('id');
  if (error || !moved?.length) {
    if (error) console.error('requeue failed', error.message);
    return NextResponse.json({ error: 'Could not save your answers' }, { status: 500 });
  }
  after(() => startWorkflow('apply-worker.yml'));
  return NextResponse.json({ ok: true });
}

/** Forget one saved answer. RLS limits this to the user's own rows. */
export async function DELETE(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 }); }
  const parsed = parse(z.object({ key: z.string().min(1).max(300) }), raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { error } = await supabase.from('saved_answers').delete().eq('user_id', user.id).eq('question_key', parsed.data.key);
  if (error) return NextResponse.json({ error: 'Could not delete that answer' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
