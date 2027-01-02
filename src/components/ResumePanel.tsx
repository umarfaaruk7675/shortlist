'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { FileUp, PencilLine } from 'lucide-react';
import { FileName } from '@/components/ProfileSections';
import { SkillForm } from '@/components/SkillCheck';
import { storeOriginal } from '@/lib/resume/store-original';

/**
 * The profile's resume card: the resume laid out neatly (rendered by the
 * server and passed in as children), its recognised skills, and two ways to
 * change it: edit in the resume builder, or replace it from a file. There is
 * no raw text box any more; edits happen in the builder.
 */
export function ResumePanel({ skills, hasResume, fileName, ownPdf, children }: { skills: string[]; hasResume: boolean; fileName: string; ownPdf: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function replace(file: File) {
    setBusy(true);
    setMsg(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const parsed = await fetch('/api/resume/parse', { method: 'POST', body });
      const pj = await parsed.json().catch(() => ({}));
      if (!parsed.ok) { setMsg({ ok: false, text: pj.error ?? 'Could not read that file.' }); return; }
      const saved = await fetch('/api/resume', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ resume: { label: 'Default', text: pj.text } }),
      });
      const sj = await saved.json().catch(() => ({}));
      if (!saved.ok) { setMsg({ ok: false, text: sj.error ?? 'Could not save it.' }); return; }
      await storeOriginal(file);
      setMsg({ ok: true, text: 'Resume replaced. Your matches are being scored again.' });
      router.refresh();
    } catch {
      setMsg({ ok: false, text: 'Upload failed. Check your connection.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="resbar">
        <Link className="btn btn-primary btn-sm" href="/onboarding/resume?next=/dashboard/settings">
          <PencilLine /> {hasResume ? 'Edit in resume builder' : 'Build my resume'}
        </Link>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? <span className="spin" /> : <FileUp />} {busy ? 'Reading…' : 'Replace from file'}
        </button>
        <span className="fine">PDF, .docx or text, up to 5 MB</span>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,application/pdf"
          hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void replace(f); e.target.value = ''; }}
        />
      </div>

      <AnimatePresence>
        {msg && (
          <motion.p className={`msg ${msg.ok ? 'msg-ok' : 'msg-err'}`} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {msg.text}
          </motion.p>
        )}
      </AnimatePresence>

      {hasResume && <FileName current={fileName} />}

      {skills.length > 0 && (
        <div className="field">
          <span className="label">Recognised skills <span className="opt">the only ones Shortliz may claim for you</span></span>
          <div className="chips">
            {skills.map((s) => <span className="kw kw-y" key={s}>{s}</span>)}
          </div>
        </div>
      )}

      {hasResume && (
        <details className="more">
          <summary>Add a skill you learned</summary>
          <SkillForm ownPdf={ownPdf} />
        </details>
      )}

      {hasResume ? children : <p className="fine">No resume yet. Build one or upload a file.</p>}
    </div>
  );
}
