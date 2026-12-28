'use client';

import { useState } from 'react';

export interface SavedAnswer { question_key: string; question: string; answer: string }

/** Answers reused on every form that asks the same question. */
export function SavedAnswers({ initial }: { initial: SavedAnswer[] }) {
  const [rows, setRows] = useState(initial);
  const [err, setErr] = useState('');

  async function forget(key: string) {
    setErr('');
    const res = await fetch('/api/answers', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) }).catch(() => null);
    if (!res?.ok) return setErr('Could not delete that answer. Try again.');
    setRows((r) => r.filter((x) => x.question_key !== key));
  }

  return (
    <div className="card-body">
      {rows.length === 0 && <p className="fine">Nothing saved yet. When a form asks something new, answer it once in the Tracker and it is kept here.</p>}
      {rows.map((r) => (
        <div className="elig" key={r.question_key}>
          <b>{r.question}</b>
          <span>{r.answer.replace(/\n/g, ', ')}</span>
          <button type="button" className="act" style={{ marginTop: 6 }} onClick={() => void forget(r.question_key)} aria-label={`Delete the saved answer to ${r.question}`}>Delete</button>
        </div>
      ))}
      {err && <p className="msg msg-err" role="alert">{err}</p>}
    </div>
  );
}
