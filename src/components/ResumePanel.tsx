'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { FileUp } from 'lucide-react';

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
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: json.error ?? 'Could not read that file.' });
      else {
        setText(json.text);
        setMsg({ ok: true, text: `Read ${Number(json.characters ?? 0).toLocaleString()} characters. Save to keep it.` });
      }
    } catch {
      setMsg({ ok: false, text: 'Upload failed. Check your connection.' });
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
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok ? { ok: true, text: json.message ?? 'Saved.' } : { ok: false, text: json.error ?? 'Could not save.' });
      if (res.ok) router.refresh();
    } catch {
      setMsg({ ok: false, text: 'Save failed. Check your connection.' });
    } finally {
      setBusy(false);
    }
  }

  const tooShort = text.trim().length < 120;

  return (
    <div className="card-body">
      <div className="resbar">
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => fileRef.current?.click()} disabled={parsing}>
          {parsing ? <span className="spin" /> : <FileUp />} {parsing ? 'Reading…' : 'Replace from file'}
        </button>
        <span className="fine">PDF, .docx or text, up to 5 MB</span>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,application/pdf"
          hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }}
        />
      </div>

      {skills.length > 0 && (
        <div className="field">
          <span className="label">Recognised skills <span className="opt">the only ones Shortlist may claim for you</span></span>
          <div className="chips">
            {skills.map((s) => <span className="kw kw-y" key={s}>{s}</span>)}
          </div>
        </div>
      )}

      <div className="field">
        <label className="label" htmlFor="resume-text">Resume text</label>
        <textarea
          id="resume-text"
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={16}
          placeholder="Paste your resume here, or upload a file above."
        />
        <span className="fine">
          {text.length.toLocaleString()} characters{tooShort ? ', at least 120 needed' : ''}. Matching reads this text, not the file&apos;s layout.
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <AnimatePresence>
          {msg && (
            <motion.span
              className={`msg ${msg.ok ? 'msg-ok' : 'msg-err'}`}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              style={{ marginRight: 'auto' }}
            >
              {msg.text}
            </motion.span>
          )}
        </AnimatePresence>
        <button className="btn btn-primary" type="button" onClick={save} disabled={busy || tooShort}>
          {busy ? 'Saving…' : 'Save resume'}
        </button>
      </div>
    </div>
  );
}
