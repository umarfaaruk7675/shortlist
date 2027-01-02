'use client';

/** Talking to the Shortliz extension from a page. It answers only on this site. */
export interface ExtMessage { type: 'pong' | 'working' | 'opened' | 'error' | 'sent' | 'skip' | 'closed'; applicationId?: string; message?: string; version?: string }

export function onExtension(fn: (m: ExtMessage) => void): () => void {
  const on = (e: MessageEvent) => { if (e.source === window && e.origin === location.origin && e.data?.source === 'shortliz-extension') fn(e.data as ExtMessage); };
  window.addEventListener('message', on);
  return () => window.removeEventListener('message', on);
}

const tell = (m: Record<string, unknown>) => window.postMessage({ source: 'shortliz', ...m }, location.origin);

/** Its version, or null when this browser does not have it. */
export function findExtension(): Promise<string | null> {
  return new Promise((done) => {
    const end = (v: string | null) => { stop(); clearTimeout(t); done(v); };
    const stop = onExtension((m) => { if (m.type === 'pong') end(m.version ?? ''); });
    const t = setTimeout(() => end(null), 1_000);
    tell({ type: 'ping' });
  });
}

/** Ask for a form to be opened and filled. Resolves to null, or what went wrong. */
export function openForm(applicationId: string, chain?: { n: number; total: number }): Promise<string | null> {
  return new Promise((done) => {
    const end = (v: string | null) => { stop(); clearTimeout(t); done(v); };
    const stop = onExtension((m) => {
      if (m.applicationId !== applicationId) return;
      if (m.type === 'opened') end(null);
      if (m.type === 'error') end(m.message ?? 'Could not open the form. Try again.');
    });
    const t = setTimeout(() => end('The form did not open. Reload this page and try again.'), 30_000);
    tell({ type: 'open', applicationId, chain });
  });
}
