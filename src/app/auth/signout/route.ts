import { createClient } from '@/lib/supabase/server';
import { NextResponse, type NextRequest } from 'next/server';

// POST only: a GET sign-out can be triggered by any <img> tag on another site.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  // A failed sign-out must not look like a successful one: the session cookie
  // would still be there. Say so on the login page instead.
  if (error && ![401, 403, 404].includes(error.status ?? 0)) {
    console.error('sign out failed', error.message);
    return NextResponse.redirect(new URL('/login?error=signout_failed', request.url), { status: 303 });
  }
  return NextResponse.redirect(new URL('/', request.url), { status: 303 });
}
