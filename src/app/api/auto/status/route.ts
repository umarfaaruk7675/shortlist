import { NextResponse } from 'next/server';
import { getUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { autoApplyStats } from '@/lib/match/run';

export const runtime = 'nodejs';

/** What auto apply has to work with for the signed-in user. */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const stats = await autoApplyStats(createAdminClient(), user.id);
  return NextResponse.json({ ...stats, canRunNow: !!(process.env.GITHUB_DISPATCH_TOKEN && process.env.GITHUB_REPO) });
}
