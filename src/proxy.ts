import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED = ['/dashboard', '/onboarding'];

// Next 16 renamed middleware to proxy. Same job: refresh the session cookie
// and keep signed-out visitors out of the app.
export async function proxy(request: NextRequest) {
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

  const path = request.nextUrl.pathname;
  if (!user && PROTECTED.some((p) => path.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', path);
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

// Only pages that need a session. API routes check the user themselves, and
// the public pages need no auth round trip on every click.
export const config = {
  matcher: ['/', '/dashboard/:path*', '/onboarding/:path*', '/login', '/auth/:path*'],
};
