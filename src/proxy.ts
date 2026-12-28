import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isPublic } from '@/lib/routes';

// Next 16 renamed middleware to proxy. Same job: refresh the session cookie
// and keep signed-out visitors out of everything not listed as public.
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const open = isPublic(path);
  // Public pages that look the same signed in or out need no session work.
  if (open && path !== '/' && path !== '/login') return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet: { name: string; value: string; options: CookieOptions }[]) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  // getClaims() verifies the token's signature (locally with asymmetric keys,
  // else against the auth server) and refreshes a session about to expire.
  // getSession() only reads the cookie, so it must never gate access.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ?? null;

  if (!user && !open) {
    if (path.startsWith('/api/')) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401, headers: { 'cache-control': 'no-store' } });
    }
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  // Signed-in visitors have no business on the sign-in page or the landing
  // page: send them to the app. /auth/* (the OAuth callback) is left alone.
  if (user && (path === '/login' || path === '/')) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return response;
}

// Everything except the site's own static files. Named one by one: a pattern
// such as "anything with a dot" would let /api/x.json skip the check.
export const config = {
  matcher: ['/((?!_next/static/|_next/image|favicon\\.ico$|icon\\.svg$|robots\\.txt$|pdf\\.worker\\.min\\.mjs$).*)'],
};
