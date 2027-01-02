import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient, getUser } from '@/lib/supabase/server';
import { latestNotes } from '@/lib/notifications';

export const runtime = 'nodejs';

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  return NextResponse.json({ notes: await latestNotes(await createClient(), user.id) }, { headers: { 'cache-control': 'no-store' } });
}

/** Mark one, one kind, or all as read. Row level security keeps this to the user's own. */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const parsed = z.object({ id: z.string().uuid().optional(), kind: z.literal('skills').optional() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Unknown notification' }, { status: 400 });
  const supabase = await createClient();
  let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
  if (parsed.data.id) q = q.eq('id', parsed.data.id);
  if (parsed.data.kind) q = q.eq('kind', parsed.data.kind);
  const { error } = await q;
  if (error) return NextResponse.json({ error: 'Could not save that' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
