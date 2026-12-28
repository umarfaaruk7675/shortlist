'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PendingQuestion } from '@/lib/form-answers';

/** The questions one application is waiting on, answered in place. */
export function AnswerQuestions({ applicationId, questions }: { applicationId: string; questions: PendingQuestion[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string | string[]>>({});
  const [reuse, setReuse] = useState<Record<string, boolean>>(() => Object.fromEntries(questions.map((q) => [q.key, q.reuse && !q.personal])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const set = (k: string, v: string | string[]) => setValues((s) => ({ ...s, [k]: v }));
  const answered = (q: PendingQuestion) => { const v = values[q.key]; return Array.isArray(v) ? v.length > 0 : !!v?.trim(); };
  const left = questions.filter((q) => !answered(q)).length;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/answers', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ applicationId, answers: questions.map((q) => ({ key: q.key, value: values[q.key] ?? '', reuse: !!reuse[q.key] })) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? 'Could not save your answers.'); setBusy(false); return; }
      router.refresh();
    } catch {
      setErr('Check your connection and try again.'); setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="act go" style={{ marginTop: 8 }} onClick={() => setOpen(true)}>
        Answer {questions.length === 1 ? '1 question' : `${questions.length} questions`}
      </button>
    );
  }

  return (
    <form className="qa" onSubmit={(e) => void save(e)}>
      {questions.map((q, i) => {
        const id = `q-${applicationId}-${i}`;
        const v = values[q.key];
        return (
          <div className="field" key={q.key} role={q.kind === 'multi' ? 'group' : undefined} aria-labelledby={q.kind === 'multi' ? `${id}-l` : undefined}>
            {q.kind !== 'check' && <label className="label" id={`${id}-l`} htmlFor={q.kind === 'multi' ? undefined : id}>{q.label}</label>}
            {q.kind === 'choice' && (
              <select id={id} className="input" value={(v as string) ?? ''} onChange={(e) => set(q.key, e.target.value)}>
                <option value="">Choose one</option>
                {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            {q.kind === 'multi' && q.options.map((o) => {
              const list = (v as string[]) ?? [];
              return (
                <label className="qa-opt" key={o}>
                  <input type="checkbox" checked={list.includes(o)} onChange={(e) => set(q.key, e.target.checked ? [...list, o] : list.filter((x) => x !== o))} /> {o}
                </label>
              );
            })}
            {q.kind === 'check' && (
              <label className="qa-opt">
                <input type="checkbox" checked={v === 'Yes'} onChange={(e) => set(q.key, e.target.checked ? 'Yes' : '')} /> {q.label}
              </label>
            )}
            {q.kind === 'textarea' && <textarea id={id} className="input" rows={4} maxLength={4000} value={(v as string) ?? ''} onChange={(e) => set(q.key, e.target.value)} />}
            {(q.kind === 'text' || q.kind === 'number') && (
              <input id={id} className="input" type={q.kind === 'number' ? 'number' : 'text'} step="any" maxLength={1000} value={(v as string) ?? ''} onChange={(e) => set(q.key, e.target.value)} />
            )}
            {q.personal
              ? <span className="fine">Used for this application only.</span>
              : (
                <label className="qa-opt fine">
                  <input type="checkbox" checked={!!reuse[q.key]} onChange={(e) => setReuse((s) => ({ ...s, [q.key]: e.target.checked }))} /> Use this answer when other companies ask the same question
                </label>
              )}
          </div>
        );
      })}
      {err && <p className="msg msg-err" role="alert">{err}</p>}
      <div className="qa-row">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || left > 0}>{busy ? 'Saving…' : left > 0 ? `${left} left` : 'Save and apply'}</button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setOpen(false)}>Close</button>
      </div>
    </form>
  );
}
