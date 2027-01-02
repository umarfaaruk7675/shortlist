'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Play, ListPlus, RefreshCw } from 'lucide-react';

interface Stats {
  autoApply: boolean; minScore: number; ready: number; at10Lower: number; at20Lower: number;
  manualOnly: number; queued: number; canRunNow: boolean;
}

/** What auto apply can do right now, why, and buttons to act on it. */
export function AutoApplyStatus() {
  const [s, setS] = useState<Stats | null>(null);
  const [busy, setBusy] = useState<'' | 'queue' | 'run'>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/auto/status', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setS(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the first load is a fetch on mount
  useEffect(() => { void load(); }, [load]);

  async function act(kind: 'queue' | 'run') {
    setBusy(kind); setMsg(null);
    try {
      const r = await fetch(`/api/auto/${kind}`, { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg({ ok: false, text: j.error ?? 'Something went wrong.' });
      else setMsg({ ok: true, text: kind === 'run'
        ? `Started. ${j.queued ? `${j.queued} new job${j.queued > 1 ? 's' : ''} queued. ` : ''}Results show in the Tracker in 5 to 10 minutes.`
        : j.queued ? `${j.queued} job${j.queued > 1 ? 's' : ''} added to the queue. They are being prepared now; see the Tracker.` : 'Nothing new to queue at your current score.' });
      await load();
    } catch { setMsg({ ok: false, text: 'Check your connection and try again.' }); }
    finally { setBusy(''); }
  }

  if (!s) return <div className="aas aas-loading"><span className="spin" /> Checking what auto apply can do…</div>;

  return (
    <div className="aas">
      <div className="aas-grid">
        <div><b>{s.ready}</b><span>ready to apply at {s.minScore}%+</span></div>
        <div><b>{s.queued}</b><span>waiting in the queue</span></div>
        <div><b>{s.manualOnly}</b><span>good matches to apply yourself</span></div>
      </div>
      {!s.autoApply && <p className="aas-note">Auto apply is off. Switch it on below to have applications found and prepared for you.</p>}
      {s.autoApply && s.ready === 0 && s.at20Lower > 0 && (
        <p className="aas-note">No job reaches {s.minScore}% yet. At {s.minScore - 10}% there {s.at10Lower === 1 ? 'is' : 'are'} <b>{s.at10Lower}</b>, at {s.minScore - 20}% <b>{s.at20Lower}</b>. Lower the minimum score below if you want more applications.</p>
      )}
      {s.manualOnly > 0 && (
        <p className="aas-note">{s.manualOnly} strong match{s.manualOnly > 1 ? 'es are' : ' is'} on sites auto apply cannot fill (Workday, SmartRecruiters, email). Apply to those from <Link href="/dashboard">your matches</Link>.</p>
      )}
      <div className="aas-actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy || !s.autoApply} onClick={() => void act('queue')}><ListPlus /> {busy === 'queue' ? 'Queuing…' : 'Queue jobs now'}</button>
        {s.canRunNow && <button type="button" className="btn btn-primary btn-sm" disabled={!!busy || !s.autoApply} onClick={() => void act('run')}><Play /> {busy === 'run' ? 'Starting…' : 'Run auto apply now'}</button>}
        <button type="button" className="btn btn-quiet btn-sm" disabled={!!busy} onClick={() => void load()} aria-label="Refresh"><RefreshCw /></button>
      </div>
      {msg && <p className={`msg ${msg.ok ? 'msg-ok' : 'msg-err'}`} role="status">{msg.text}</p>}
    </div>
  );
}
