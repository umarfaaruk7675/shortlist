'use client';

import type { CSSProperties } from 'react';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export interface MatchCardData {
  id: string;
  score: number;
  title: string;
  company: string;
  place: string;
  posted: string;
  applyUrl: string;
  remote: boolean;
  saved: boolean;
  covered: string[];
  missing: string[];
}

/** Four tints rotate so a row of cards reads as a row, not a wall. */
const TONE = ['t-violet', 't-mint', 't-blush', 't-sand'];

export function MatchCard({ m, index, threshold }: { m: MatchCardData; index: number; threshold: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [gone, setGone] = useState(false);
  const [saved, setSaved] = useState(m.saved);
  const [err, setErr] = useState('');

  async function act(action: 'save' | 'unsave' | 'pass') {
    setErr('');
    const res = await fetch('/api/match', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: m.id, action }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error ?? 'That did not save.');
      // Put the card back rather than leaving the screen lying about state.
      if (action === 'pass') setGone(false);
      if (action === 'save') setSaved(false);
      if (action === 'unsave') setSaved(true);
      return;
    }
    startTransition(() => router.refresh());
  }

  if (gone) return null;

  return (
    <article className={`jcard ${TONE[index % TONE.length]}`}>
      <div className="jcard-top">
        <span className="jcard-place">{m.remote ? 'Remote' : m.place || '—'}</span>
        <span
          className={`jcard-ring${m.score >= threshold ? ' hi' : ''}`}
          style={{ '--p': Math.max(0, Math.min(100, m.score)) } as CSSProperties}
        >
          <b>{m.score}%</b>
          <small>match</small>
        </span>
      </div>
      <div className="jcard-when">{m.posted}</div>
      <h3 className="jcard-title">{m.title}</h3>

      {(m.covered.length > 0 || m.missing.length > 0) && (
        <div className="jcard-kws">
          {m.covered.slice(0, 4).map((k) => <span className="kw kw-y" key={`y${k}`}>{k}</span>)}
          {m.missing.slice(0, 2).map((k) => <span className="kw kw-n" key={`n${k}`}>{k}</span>)}
        </div>
      )}

      <div className="jcard-foot">
        <span className="jcard-co">{m.company}</span>
        <span className="jcard-acts">
          <button
            className="mini"
            type="button"
            disabled={pending}
            onClick={() => { setGone(true); void act('pass'); }}
          >Pass</button>
          <button
            className={`mini${saved ? ' on' : ''}`}
            type="button"
            disabled={pending}
            onClick={() => { const next = !saved; setSaved(next); void act(next ? 'save' : 'unsave'); }}
          >{saved ? 'Saved' : 'Save'}</button>
          <a className="mini go" href={m.applyUrl} target="_blank" rel="noopener noreferrer nofollow">Apply ↗</a>
        </span>
      </div>
      {err && <div className="jcard-err">{err}</div>}
    </article>
  );
}
