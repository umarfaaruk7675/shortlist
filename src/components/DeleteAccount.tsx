'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';

/** The last section of Profile: delete the account and every piece of data in it. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function go() {
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/account/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: text.trim() }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? 'Could not delete the account.'); setBusy(false); return; }
      // A full reload on purpose: every cached page of the old session must go.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/?deleted=1');
    } catch {
      setErr('Check your connection and try again.'); setBusy(false);
    }
  }

  return (
    <section className="card danger-zone">
      <div className="card-head"><h2>Delete account</h2></div>
      <div className="card-body">
        <p className="fine">Deletes your resume, profile, preferences, matches and application history straight away. Applications already sent stay with those employers. This cannot be undone.</p>
        {!open ? (
          <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => setOpen(true)}><Trash2 /> Delete my account</button>
        ) : (
          <div className="danger-confirm">
            <label className="label" htmlFor="del-confirm">Type DELETE to confirm</label>
            <div className="danger-row">
              <input id="del-confirm" className="input" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" placeholder="DELETE" />
              <button type="button" className="btn btn-primary danger-btn" disabled={busy || text.trim() !== 'DELETE'} onClick={() => void go()}>{busy ? 'Deleting…' : 'Delete forever'}</button>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setOpen(false); setText(''); }}>Cancel</button>
            </div>
            {err && <p className="msg msg-err" role="alert">{err}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
