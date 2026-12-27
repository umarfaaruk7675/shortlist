import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit } from '@/lib/ratelimit';

export const runtime = 'nodejs';

/**
 * Deletes the signed-in user's account and everything tied to it: the resume
 * file and the form screenshots in storage, then the auth user, which cascades to profile, resume,
 * preferences, matches and applications. Needs { confirm: "DELETE" }.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  // A destructive action: check the session against the auth server itself.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`account-delete:${user.id}`, 5, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });

  const body = await request.json().catch(() => null) as { confirm?: unknown } | null;
  if (body?.confirm !== 'DELETE') return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 });

  const admin = createAdminClient();
  await admin.storage.from('resumes').remove([`${user.id}/resume.pdf`, `${user.id}/resume.docx`]).catch(() => undefined);
  // Screenshots of filled-in forms hold name, phone and answers, and storage
  // does not cascade with the auth user. Page by page until none are left.
  for (let i = 0; i < 50; i++) {
    const { data: shots } = await admin.storage.from('previews').list(user.id, { limit: 100 });
    if (!shots?.length) break;
    const { error: rmErr } = await admin.storage.from('previews').remove(shots.map((f) => `${user.id}/${f.name}`));
    if (rmErr) { console.error('preview cleanup failed', rmErr.message); break; }
  }
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error('account delete failed', error.message);
    return NextResponse.json({ error: `Could not delete the account. Write to us and we will do it by hand.` }, { status: 500 });
  }
  await supabase.auth.signOut().catch(() => undefined);
  return NextResponse.json({ ok: true });
}
