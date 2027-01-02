import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit } from '@/lib/ratelimit';
import { parse } from '@/lib/validation';
import { isFormHost } from '@/lib/extension';

export const runtime = 'nodejs';

/**
 * The user sent this application themselves. Either the extension saw the
 * employer's confirmation page (`ref` is its address) or they said so.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const limit = await rateLimit(`ext-sent:${user.id}`, 120, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Try again in a few minutes.' }, { status: 429 });

  const parsed = parse(z.object({ applicationId: z.string().uuid(), ref: z.string().max(2000).optional() }), await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: 'Unknown application' }, { status: 400 });
  const { applicationId, ref } = parsed.data;
  let proof = 'sent by you';
  if (ref && isFormHost(ref)) { const u = new URL(ref); proof = `${u.origin}${u.pathname}`.slice(0, 500); }

  const db = createAdminClient();
  const { data: app } = await db.from('applications').select('id, status, submit_attempted_at')
    .eq('id', applicationId).eq('user_id', user.id).maybeSingle();
  if (!app) return NextResponse.json({ error: 'Unknown application' }, { status: 404 });
  if (app.status === 'submitted') return NextResponse.json({ ok: true });

  const now = new Date().toISOString();
  const { data: done, error } = await db.from('applications')
    .update({
      status: 'submitted', submitted_at: now, submit_attempted_at: app.submit_attempted_at ?? now, confirmation_ref: proof,
      needs_human_reason: null, last_error: null, pending_questions: [],
    })
    .eq('id', app.id).eq('user_id', user.id).in('status', ['queued', 'needs_human', 'failed']).select('id');
  if (error) {
    console.error('mark sent failed', error.message);
    return NextResponse.json({ error: 'Could not save that. Try again.' }, { status: 500 });
  }
  if (!done?.length) return NextResponse.json({ error: 'This application cannot be changed right now.' }, { status: 409 });
  return NextResponse.json({ ok: true });
}
