'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bookmark, X } from 'lucide-react';
import { ApplyCheck } from '@/components/ApplyCheck';

export interface MatchRowData {
  /** Match row id. Null for a job that has not been scored for this user yet. */
  id: string | null;
  /** Job id, for the details page. */
  jobId: string;
  score: number | null;
  title: string;
  company: string;
  place: string;
  posted: string;
  applyUrl: string;
  remote: boolean;
  saved: boolean;
  covered: string[];
  missing: string[];
  /** Optional extra line: department, salary. */
  extra?: string | null;
  /** Where the job came from, when it matters: "Verified employer", "via Adzuna". */
  badge?: string | null;
}

/** "Ann Arbor, MI; Chicago, IL; ..." becomes "Ann Arbor, MI +7 more" on a card. */
export function shortPlace(place: string | null | undefined): string {
  if (!place) return '';
  const parts = place.split(/\s*[;|\/]\s*|\s+or\s+/).map((x) => x.trim()).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} +${parts.length - 1} more` : place;
}

/** One match as a line in a list: score, role, why it fits, and what to do. */
export function MatchRow({ m, threshold }: { m: MatchRowData; threshold: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [gone, setGone] = useState(false);
  const [saved, setSaved] = useState(m.saved);
  const [err, setErr] = useState('');
  const scored = m.id !== null && m.score !== null;

  async function act(action: 'save' | 'unsave' | 'pass') {
    setErr('');
    const res = await fetch('/api/match', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: m.id, action }),
    }).catch(() => null);
    if (!res?.ok) {
      const j = res ? await res.json().catch(() => ({})) : {};
      setErr(j.error ?? 'That did not save. Try again.');
      // Put the row back rather than leaving the screen lying about state.
      if (action === 'pass') setGone(false); else setSaved(action === 'unsave');
      return;
    }
    if (action === 'pass') startTransition(() => router.refresh());
  }

  if (gone) return null;
  const where = m.remote ? 'Remote' : shortPlace(m.place) || 'Location not listed';

  return (
    <li className="mrow">
      <span className={`mrow-score${scored && m.score! >= threshold ? ' hi' : ''}`} aria-label={scored ? `${m.score}% match` : 'Not scored yet'}>
        {scored ? <>{m.score}<i>%</i></> : 'New'}
      </span>
      <div className="mrow-main">
        <h3><Link href={`/dashboard/jobs/${m.jobId}`}>{m.title}</Link></h3>
        <p>{m.company} · {where} · {m.posted}{m.extra ? ` · ${m.extra}` : ''}{m.badge ? ` · ${m.badge}` : ''}</p>
        {(m.covered.length > 0 || m.missing.length > 0) && (
          <p className="mrow-why">
            {m.covered.length > 0 && <>You have {m.covered.slice(0, 4).join(', ')}</>}
            {m.covered.length > 0 && m.missing.length > 0 && '. '}
            {m.missing.length > 0 && <span>Missing {m.missing.slice(0, 2).join(', ')}</span>}
          </p>
        )}
        {err && <p className="mrow-err" role="alert">{err}</p>}
      </div>
      <div className="mrow-act">
        {scored && (
          <>
            <button type="button" className="icon-btn" disabled={pending} onClick={() => { setGone(true); void act('pass'); }} aria-label={`Hide ${m.title}`} title="Not interested"><X /></button>
            <button type="button" className={`icon-btn${saved ? ' on' : ''}`} disabled={pending} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save for later'} title={saved ? 'Saved' : 'Save'}
              onClick={() => { const next = !saved; setSaved(next); void act(next ? 'save' : 'unsave'); }}><Bookmark /></button>
          </>
        )}
        <ApplyCheck jobId={m.jobId} applyUrl={m.applyUrl} className="btn2" />
      </div>
    </li>
  );
}
