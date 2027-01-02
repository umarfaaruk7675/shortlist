'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EXTENSION_VERSION } from '@/lib/extension';

type State = 'idle' | 'working' | 'opened' | 'missing' | 'old' | 'error';

/**
 * Open this application's form in the user's own browser with everything
 * filled in, through the Shortliz extension; and mark it applied once sent.
 */
export function BrowserFinish({ applicationId, canFill, maybeSent, quiet }: { applicationId: string; canFill: boolean; maybeSent: boolean; quiet: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>('idle');
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<'' | 'open' | 'sent'>('');
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.source !== 'shortliz-extension') return;
      const m = e.data as { type: string; applicationId?: string; message?: string; version?: string };
      if (m.applicationId !== applicationId) return;
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      if (m.type === 'working') setState('working');
      if (m.type === 'opened') { setState(m.version === EXTENSION_VERSION ? 'opened' : 'old'); router.refresh(); }
      if (m.type === 'error') { setState('error'); setErr(m.message ?? 'Could not open the form. Try again.'); }
      if (m.type === 'sent') router.refresh();
    };
    window.addEventListener('message', on);
    return () => { window.removeEventListener('message', on); if (timer.current) clearTimeout(timer.current); };
  }, [applicationId, router]);

  function open() {
    setAsk(''); setErr(''); setState('working');
    // No reply means the extension is not installed in this browser.
    timer.current = setTimeout(() => setState('missing'), 1_200);
    window.postMessage({ source: 'shortliz', type: 'open', applicationId }, location.origin);
  }

  async function markSent() {
    setBusy(true); setErr('');
    const res = await fetch('/api/extension/sent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ applicationId }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setAsk(''); router.refresh(); return; }
    const j = res ? await res.json().catch(() => null) : null;
    setState('error'); setErr(j?.error ?? 'Could not save that. Try again.');
  }

  return (
    <div className="bf">
      <div className="bf-row">
        {canFill && (
          <button type="button" className={quiet ? 'act' : 'act go'} disabled={state === 'working'} onClick={() => (maybeSent ? setAsk('open') : open())}>
            {state === 'working' ? 'Opening…' : 'Finish in my browser'}
          </button>
        )}
        <button type="button" className="act" onClick={() => setAsk('sent')}>I sent it</button>
      </div>
      {ask === 'open' && (
        <p className="bf-note" role="status">
          This one may already be with the employer. Check your email for a confirmation first, so you do not apply twice.{' '}
          <button type="button" className="link" onClick={open}>Nothing came, open it</button>{' '}
          <button type="button" className="link" onClick={() => setAsk('')}>Cancel</button>
        </p>
      )}
      {ask === 'sent' && (
        <p className="bf-note" role="status">
          Did the employer confirm it?{' '}
          <button type="button" className="link" disabled={busy} onClick={() => void markSent()}>{busy ? 'Saving…' : 'Yes, mark as applied'}</button>{' '}
          <button type="button" className="link" onClick={() => setAsk('')}>Cancel</button>
        </p>
      )}
      {state === 'missing' && <p className="bf-note" role="status">This needs the free Shortliz extension, in Chrome on a computer. <Link className="link" href="/dashboard/extension">Get it</Link></p>}
      {state === 'old' && <p className="bf-note" role="status">The form is open in a new tab. Your extension is an old version. <Link className="link" href="/dashboard/extension">Update it</Link></p>}
      {state === 'opened' && <p className="bf-note" role="status">The form is open in a new tab. Check it there and press Submit.</p>}
      {state === 'error' && <p className="msg-err" role="alert">{err}</p>}
    </div>
  );
}
