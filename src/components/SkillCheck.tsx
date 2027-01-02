'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';

/** Add a skill to the saved resume. No file to upload again. */
export function SkillForm({ ownPdf, onAdded, other }: { ownPdf: boolean; onAdded?: (text: string) => void; other?: React.ReactNode }) {
  const id = useId();
  const router = useRouter();
  const [skill, setSkill] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = await fetch('/api/resume/skill', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ skill, note }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) { setMsg({ ok: false, text: j.error ?? 'Could not add that. Check your connection.' }); return; }
    const text = j.added === false ? `${skill.trim()} is already on your resume.` : `${skill.trim()} added. Your matches are scored with it now.`;
    setSkill(''); setNote('');
    if (onAdded) onAdded(text); else setMsg({ ok: true, text });
    router.refresh();
  }

  return (
    <form className="skillform" onSubmit={(e) => void add(e)}>
      <div className="row-2">
        <div className="field"><label className="label" htmlFor={`${id}s`}>Skill</label><input id={`${id}s`} name="skill" className="input" maxLength={60} required placeholder="LangChain" value={skill} onChange={(e) => setSkill(e.target.value)} /></div>
        <div className="field"><label className="label" htmlFor={`${id}w`}>Where you used it</label><input id={`${id}w`} name="where" className="input" minLength={3} maxLength={60} required placeholder="College project, job or course" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
      {ownPdf && <p className="fine">We cannot write inside the PDF you uploaded. After you add a skill, employers get a plain resume made from the same text. To keep your own design, replace the file instead.</p>}
      <div className="skillform-foot">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !skill.trim() || note.trim().length < 3}>{busy ? 'Adding…' : 'Add skill'}</button>
        {other}
      </div>
      {msg && <p className={`msg ${msg.ok ? 'msg-ok' : 'msg-err'}`} role="status">{msg.text}</p>}
    </form>
  );
}

/** The weekly question, opened from its notification. Goes away once answered. */
export function SkillDialog({ ownPdf, onClose, onAnswered }: { ownPdf: boolean; onClose: () => void; onAnswered: (text?: string) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current?.open) box.current?.showModal(); }, []);
  // On the page itself, not in the header, whose button styles would apply.
  return createPortal(
    <dialog ref={box} className="skilldlg" aria-labelledby="skills-h" onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <div className="skilldlg-in">
        <button type="button" className="modal-x" onClick={() => box.current?.close()} aria-label="Close"><X /></button>
        <h2 id="skills-h">Learned any new skills this week?</h2>
        <p className="hint">They go on your saved resume. You can also add skills any time in Profile.</p>
        <SkillForm ownPdf={ownPdf} onAdded={onAnswered} other={<button type="button" className="btn btn-quiet btn-sm" onClick={() => onAnswered()}>Nothing new</button>} />
      </div>
    </dialog>,
    document.body,
  );
}
