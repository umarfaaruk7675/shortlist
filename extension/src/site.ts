/** On the Shortliz site: takes the "Finish in my browser" press, and saves what was sent. */
import { EXTENSION_VERSION, type FormPacket } from '../../src/lib/extension';
import type { Sent, ToBackground } from './types';

const ask = <T>(m: ToBackground) => chrome.runtime.sendMessage(m) as Promise<T>;
const tell = (m: Record<string, unknown>) => window.postMessage({ source: 'shortliz-extension', version: EXTENSION_VERSION, ...m }, location.origin);
const post = (path: string, body: unknown) => fetch(`${location.origin}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function open(applicationId: string, chain?: FormPacket['chain']) {
  tell({ type: 'working', applicationId });
  try {
    const res = await post('/api/extension/packet', { applicationId });
    const data = await res.json() as FormPacket & { error?: string };
    if (!res.ok) throw new Error(data.error);
    const r = await ask<{ ok?: true; error?: string }>({ type: 'open', packet: chain ? { ...data, chain } : data });
    if (!r?.ok) throw new Error(r?.error);
    tell({ type: 'opened', applicationId });
  } catch (e) {
    tell({ type: 'error', applicationId, message: (e instanceof Error && e.message) || 'Could not open the form. Try again.' });
  }
}

let flushing = false;
async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    for (const s of (await ask<Sent[] | null>({ type: 'pending' })) ?? []) {
      const res = await post('/api/extension/sent', { applicationId: s.applicationId, ref: s.ref });
      // Signed out, or another account: keep it for the right one.
      if (!res.ok && res.status !== 409) continue;
      await ask({ type: 'saved', applicationId: s.applicationId });
      tell({ type: 'sent', applicationId: s.applicationId });
    }
  } catch { /* the next page load tries again */ } finally { flushing = false; }
}

window.addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.source !== 'shortliz') return;
  if (e.data.type === 'ping') tell({ type: 'pong' });
  if (e.data.type === 'open' && typeof e.data.applicationId === 'string') {
    const c = e.data.chain;
    void open(e.data.applicationId, Number.isInteger(c?.n) && Number.isInteger(c?.total) ? { n: c.n, total: c.total } : undefined);
  }
});
chrome.runtime.onMessage.addListener((m) => { 
  if (m?.type === 'flush') void flush();
  if (m?.type === 'skip' || m?.type === 'closed') tell({ type: m.type, applicationId: m.applicationId });
});
void flush();
