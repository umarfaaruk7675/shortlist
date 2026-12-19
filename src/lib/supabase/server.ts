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
export const getUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
});
