'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { findExtension, onExtension, openForm } from '@/lib/extension-client';

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * Apply to everything that is waiting, one form after another: each opens in
 * the user's browser already filled in, and the next follows once they have
 * pressed Submit (or Skip).
 */
export function ApplyAll({ ids }: { ids: string[] }) {
  const router = useRouter();
  const [run, setRun] = useState<{ list: string[]; at: number; sent: number; note: string; paused: boolean } | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useRef(run);
  useEffect(() => { live.current = run; }, [run]);

  /** Open the form at `at`; anything that will not open is passed over. */
  async function open(list: string[], at: number, sent: number) {
    let failed = 0;
    for (let i = at; i < list.length; i++) {
      setRun({ list, at: i, sent, paused: false, note: 'Opening the form\u2026' });
      const problem = await openForm(list[i]!, { n: i + 1, total: list.length });
      if (!problem) {
        setRun({ list, at: i, sent, paused: false, note: 'Check it in the other tab and press Submit. The next one follows by itself.' });
        return;
      }
      failed++;
    }
    setRun({ list, at: list.length, sent, paused: false, note: failed ? `${plural(failed, 'form')} could not be opened. See the reason on each one below, or try it on its own.` : '' });
    router.refresh();
  }
  const go = useRef(open);
  useEffect(() => { go.current = open; });

  useEffect(() => onExtension((m) => {
    const r = live.current;
    if (!r || r.at >= r.list.length || m.applicationId !== r.list[r.at]) return;
    if (m.type === 'sent') {
      // Leave the employer's confirmation on screen for a moment.
      const next = { ...r, sent: r.sent + 1, at: r.at + 1, note: 'Sent. Opening the next one\u2026' };
      live.current = next; setRun(next);
      setTimeout(() => void go.current(next.list, next.at, next.sent), 2_500);
    }
    if (m.type === 'skip') { live.current = { ...r, at: r.at + 1 }; void go.current(r.list, r.at + 1, r.sent); }
    if (m.type === 'closed') { const p = { ...r, paused: true, note: 'You closed that form.' }; live.current = p; setRun(p); }
  }), []);

  async function start() {
    setBusy(true); setMissing(false);
    const found = await findExtension();
    setBusy(false);
    if (found === null) { setMissing(true); return; }
    void open(ids, 0, 0);
  }

  const over = run && run.at >= run.list.length;
  if (!run && ids.length < 2) return null;
  return (
    <section className="v2-note applyall" aria-live="polite">
      {!run ? (
        <>
          <span>{missing
            ? <>This needs the free Shortliz extension, in Chrome on a computer. <Link href="/dashboard/extension">Get it</Link></>
            : <><b>{ids.length} applications are ready for you.</b> Each opens filled in. You check it and press Submit.</>}</span>
          <button type="button" className="btn2 solid" disabled={busy} onClick={() => void start()}>{busy ? 'Starting\u2026' : missing ? 'Try again' : `Apply to all ${ids.length}`}</button>
        </>
      ) : over ? (
        <>
          <span><b>Done. {plural(run.sent, 'application')} sent.</b> {run.note}</span>
          <button type="button" className="btn2" onClick={() => { setRun(null); router.refresh(); }}>Close</button>
        </>
      ) : (
        <>
          <span><b>{run.at + 1} of {run.list.length}</b> {run.note}</span>
          {run.paused && <button type="button" className="btn2 solid" onClick={() => void open(run.list, run.at, run.sent)}>Open it again</button>}
          <button type="button" className="btn2" onClick={() => (run.paused ? void open(run.list, run.at + 1, run.sent) : (setRun(null), router.refresh()))}>{run.paused ? 'Next one' : 'Stop'}</button>
        </>
      )}
    </section>
  );
}
