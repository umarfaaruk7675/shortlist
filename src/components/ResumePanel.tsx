'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';

export function ResumePanel({ initial, skills }: { initial: string; skills: string[] }) {
  const router = useRouter();
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setParsing(true);
    setMsg(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/resume/parse', { method: 'POST', body });
      const json = await res.json();
      if (!res.ok) setMsg({ ok: false, text: json.error ?? 'Could not read that file.' });
      else {
        setText(json.text);
        setMsg({ ok: true, text: `Read ${json.characters.toLocaleString()} characters. Save to keep it.` });
      }
    } catch {
      setMsg({ ok: false, text: 'Upload failed.' });
    } finally {
      setParsing(false);
    }
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/resume', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ resume: { label: 'Default', text } }),
      });
      const json = await res.json();
      setMsg(res.ok ? { ok: true, text: json.message } : { ok: false, text: json.error ?? 'Could not save.' });
      if (res.ok) router.refresh();
    } catch {
      setMsg({ ok: false, text: 'Save failed.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="autobody">
      <div className="resbar">
        <button className="mini" type="button" onClick={() => fileRef.current?.click()} disabled={parsing}>
          {parsing ? 'Reading…' : 'Replace from file'}
        </button>
        <span className="ob-fine" style={{ margin: 0 }}>PDF, .docx or text · up to 5 MB</span>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,application/pdf"
          hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }}
        />
      </div>

      {skills.length > 0 && (
        <>
          <label className="ob-lab">Recognised skills — the only ones Shortlist may claim for you</label>
          <div className="ob-chips">
            {skills.map((s) => <span className="kw kw-y" key={s}>{s}</span>)}
          </div>
        </>
      )}

      <label className="ob-lab">Résumé text</label>
      <textarea
        className="ob-in resarea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={16}
        placeholder="Paste your résumé here, or upload a file above."
      />
      <p className="ob-fine">{text.length.toLocaleString()} characters. Matching reads this text, not the file&apos;s layout.</p>

      <div className="autosave" style={{ position: 'static', padding: 0, border: 0, background: 'none' }}>
        {msg && <span className={`msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</span>}
        <button className="btn-pill solid" type="button" onClick={save} disabled={busy || text.trim().length < 120}>
          {busy ? 'Saving…' : 'Save résumé'}
        </button>
      </div>
    </div>
  );
}
