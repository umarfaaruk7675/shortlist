import type { NextRequest } from 'next/server';

/**
 * Cron routes run with the service role and touch every tenant, so they must
 * never be callable from the open internet. Vercel Cron sends CRON_SECRET as a
 * bearer token; anything without it is refused.
 */
export function authorizeCron(request: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    // Failing closed matters more here than availability: an unprotected route
    // that writes across all tenants is worse than a cron that does not run.
    return { ok: false, status: 503, error: 'CRON_SECRET is not configured' };
  }

  const header = request.headers.get('authorization') ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (!timingSafeEqual(provided, secret)) {
    return { ok: false, status: 401, error: 'unauthorized' };
  }
  return { ok: true };
}

/** Constant-time compare so the secret cannot be guessed byte by byte. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
