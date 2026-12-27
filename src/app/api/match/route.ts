import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimit } from '@/lib/ratelimit';
import { z } from 'zod';
import { parse } from '@/lib/validation';

export const runtime = 'nodejs';

const bodySchema = z.object({
  id: z.string().uuid(),
  action: z.enum(['save', 'unsave', 'pass', 'restore']),
});

/**
 * Save / pass on a scored match. These are the only two dispositions a user
 * can set by hand; everything else is set by the scoring and apply runs.
 *
 * The write goes through the user-scoped client, so RLS — not the id in the
 * body — is what stops one user touching another's row.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`match:${user.id}`, 300, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Slow down a moment.' }, { status: 429 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON' }, { status: 400 });
  }

  const parsed = parse(bodySchema, raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, action } = parsed.data;

  // Restoring must not launder a held match into an auto-apply candidate:
  // scoring held it because of a gap (unmet must-have or disqualifier), and
  // passing on it overwrote that status. The gaps are still stored on the
  // row, so put it back where scoring left it.
  let restoreTo: 'new' | 'held' = 'new';
  if (action === 'restore') {
    const { data: row } = await supabase.from('matches').select('gaps').eq('id', id).maybeSingle();
    if (Array.isArray(row?.gaps) && row.gaps.length > 0) restoreTo = 'held';
  }

  const patch =
    action === 'save' ? { saved: true }
    : action === 'unsave' ? { saved: false }
    : action === 'pass' ? { status: 'dismissed' as const }
    : { status: restoreTo };

  let update = supabase.from('matches').update(patch).eq('id', id);
  if (action === 'restore') update = update.eq('status', 'dismissed');
  const { data, error } = await update.select('id').maybeSingle();

  if (error) {
    console.error('match update failed', error.message);
    return NextResponse.json({ error: 'Could not update that job' }, { status: 500 });
  }
  // RLS filtered it out, or it does not exist. Same answer either way: we do
  // not tell one user whether another user's row exists.
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Passing on a job also cancels any application still waiting in the queue,
  // so the worker never applies to something the user turned down. RLS keeps
  // this to the user's own rows; running or submitted rows are left alone.
  if (action === 'pass') {
    const { error: cancelErr } = await supabase
      .from('applications')
      .update({ status: 'abandoned', last_error: 'Cancelled: you passed on this job' })
      .eq('match_id', id)
      .eq('status', 'queued');
    if (cancelErr) {
      console.error('queued application cancel failed', cancelErr.message);
      return NextResponse.json({ error: 'Passed, but a waiting application could not be cancelled. Try Pass again.' }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true });
}
