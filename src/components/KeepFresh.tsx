'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Re-reads the page while applications are moving: often while the worker is
 * on one, rarely while they only wait, never in a hidden tab. A few small
 * requests, instead of streaming the worker's browser.
 */
export function KeepFresh({ working, waiting }: { working: boolean; waiting: boolean }) {
  const router = useRouter();
  const every = working ? 8_000 : waiting ? 45_000 : 0;
  useEffect(() => {
    if (!every) return;
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const t = setInterval(refresh, every);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', refresh); };
  }, [every, router]);
  return null;
}
