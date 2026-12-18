/**
 * Fixed-window rate limiter backed by Postgres.
 *
 * An in-memory counter is useless on Vercel: every serverless invocation may be
 * a fresh instance, so the limit resets constantly and protects nothing. This
 * keeps counters in a table so the limit holds across instances.
 */
import { createAdminClient } from './supabase/admin';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / (windowSeconds * 1000)) * windowSeconds * 1000);
  const resetAt = new Date(windowStart.getTime() + windowSeconds * 1000);

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc('bump_rate_limit', {
      p_key: key,
      p_window_start: windowStart.toISOString(),
    });

    if (error) {
      // Fail open rather than locking everyone out of the product because the
      // limiter had a bad moment. Abuse is the lesser risk here than an outage.
      console.error('rate limit check failed', error.message);
      return { allowed: true, remaining: limit, resetAt };
    }

    const count = typeof data === 'number' ? data : limit + 1;
    return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt };
  } catch (err) {
    console.error('rate limit unavailable', err);
    return { allowed: true, remaining: limit, resetAt };
  }
}

/** Best-effort client IP from the proxy headers Vercel sets. */
export function clientIp(headers: Headers): string {
  const fwd = headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]!.trim();
  return headers.get('x-real-ip') ?? 'unknown';
}
