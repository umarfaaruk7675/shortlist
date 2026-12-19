/**
 * A same-site path to send someone to after sign-in, or the fallback.
 * Rejects "//host", "/\host" (browsers treat "\" as "/"), schemes and control
 * characters, then confirms the path resolves on our own origin.
 */
export function safeNext(next: unknown, fallback = '/dashboard'): string {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const base = 'https://shortliz.invalid';
    const url = new URL(next, base);
    // "/a/..//evil" normalises to "//evil", which a browser treats as a host.
    if (url.origin !== base || url.pathname.startsWith('//')) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
