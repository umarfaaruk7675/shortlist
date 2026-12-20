import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cache } from 'react';
import { cookies } from 'next/headers';

/** Request-scoped client. Runs as the signed-in user, so RLS applies. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet: { name: string; value: string; options: CookieOptions }[]) => {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component; the proxy (src/proxy.ts) refreshes the session instead.
          }
        },
      },
    }
  );
}

/**
 * The signed-in user for this request. Wrapped in React cache() so the layout,
 * the page and any helper that asks for the user share one auth round trip
 * instead of each making its own call to the auth server.
 */
export interface SessionUser { id: string; email?: string }

/**
 * getClaims() verifies the signed session token. With Supabase's asymmetric
 * signing keys that happens locally, with no trip to the auth server; with
 * the older shared secret it asks the auth server, exactly like getUser().
 * Either way the identity is verified, never just read from the cookie.
 */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : undefined };
});
