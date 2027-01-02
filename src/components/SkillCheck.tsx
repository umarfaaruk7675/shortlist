'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Add a skill to the saved resume. No file to upload again. */
export function SkillForm({ ownPdf }: { ownPdf: boolean }) {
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
    setMsg({ ok: true, text: j.added === false ? `${skill.trim()} is already on your resume.` : `${skill.trim()} added. Your matches are scored with it now.` });
    setSkill(''); setNote('');
    router.refresh();
  }

  return (
    <form className="skillform" onSubmit={(e) => void add(e)}>
      <div className="row-2">
        <div className="field"><label className="label" htmlFor="sk-name">Skill</label><input id="sk-name" className="input" maxLength={60} required placeholder="LangChain" value={skill} onChange={(e) => setSkill(e.target.value)} /></div>
        <div className="field"><label className="label" htmlFor="sk-where">Where you used it</label><input id="sk-where" className="input" minLength={3} maxLength={60} required placeholder="College project, job or course" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
      {ownPdf && <p className="fine">We cannot write inside the PDF you uploaded. After you add a skill, employers get a plain resume made from the same text. To keep your own design, replace the file instead.</p>}
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !skill.trim() || note.trim().length < 3}>{busy ? 'Adding…' : 'Add skill'}</button>
      {msg && <p className={`msg ${msg.ok ? 'msg-ok' : 'msg-err'}`} role="status">{msg.text}</p>}
    </form>
  );
}

/** The weekly question, at the top of Overview until it is answered. */
export function SkillCheck({ ownPdf }: { ownPdf: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function done() {
    setBusy(true);
    await fetch('/api/notifications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'skills' }) }).catch(() => null);
    window.dispatchEvent(new Event('notes-changed'));
    router.replace('/dashboard');
    router.refresh();
  }
  return (
    <section className="skillcheck" aria-labelledby="skills-h">
      <div className="v2-sec"><h2 id="skills-h">Learned any new skills this week?</h2><button type="button" className="link" disabled={busy} onClick={() => void done()}>{busy ? 'Saving…' : 'Done'}</button></div>
      <p className="hint">Add them here and they go on your saved resume. Nothing new? Press Done. We ask once a week.</p>
      <SkillForm ownPdf={ownPdf} />
    </section>
  );
}
