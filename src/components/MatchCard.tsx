'use client';

import type { CSSProperties } from 'react';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, BookmarkCheck, Clock, FileText, MapPin, X } from 'lucide-react';
import { EASE } from '@/components/motion';
import { ApplyCheck } from '@/components/ApplyCheck';

export interface MatchCardData {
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

const LOGO_TONES = ['#6e3deb', '#0f766e', '#c2410c', '#1d4ed8', '#be185d', '#475569', '#7c3aed', '#047857'];

function initials(name: string) {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

function tone(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return LOGO_TONES[h % LOGO_TONES.length];
}

export function MatchCard({ m, index, threshold }: { m: MatchCardData; index: number; threshold: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [gone, setGone] = useState(false);
  const [saved, setSaved] = useState(m.saved);
  const [err, setErr] = useState('');
  const scored = m.id !== null && m.score !== null;

  async function act(action: 'save' | 'unsave' | 'pass') {
    if (!m.id) return;
    setErr('');
    const res = await fetch('/api/match', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: m.id, action }),
    }).catch(() => null);
    if (!res || !res.ok) {
      const j = res ? await res.json().catch(() => ({})) : {};
      setErr(j.error ?? 'That did not save. Try again.');
      // Put the card back rather than leaving the screen lying about state.
      if (action === 'pass') setGone(false);
      if (action === 'save') setSaved(false);
      if (action === 'unsave') setSaved(true);
      return;
    }
    if (action === 'pass') startTransition(() => router.refresh());
  }

  const score = Math.max(0, Math.min(100, m.score ?? 0));

  return (
    <AnimatePresence>
      {!gone && (
        <motion.article
          className="jcard"
          layout
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.25 } }}
          transition={{ duration: 0.5, ease: EASE, delay: Math.min(index, 12) * 0.04 }}
          whileHover={{ y: -3 }}
        >
          <div className="jcard-top">
            <div className="jcard-co">
              <span className="jcard-logo" style={{ background: tone(m.company) }}>{initials(m.company)}</span>
              <div>
                <b>{m.company}{m.badge && <em className={`jcard-badge${m.badge === 'Verified employer' ? ' ok' : ''}`}>{m.badge}</em>}</b>
                <span title={m.place || undefined}>{m.remote ? 'Remote' : shortPlace(m.place) || 'Location not listed'}</span>
              </div>
            </div>
            {scored ? (
              <span className={`ring${score >= threshold ? ' hi' : score < 60 ? ' lo' : ''}`} style={{ '--p': score } as CSSProperties} title={`${score}% match`}>
                <b>{score}</b>
              </span>
            ) : (
              <span className="ring none" title="Not scored yet"><b>new</b></span>
            )}
          </div>

          <h3 className="jcard-title"><Link href={`/dashboard/jobs/${m.jobId}`}>{m.title}</Link></h3>

          <div className="jcard-meta">
            <span><Clock />{m.posted}</span>
            {m.place && !m.remote && <span title={m.place}><MapPin />{shortPlace(m.place)}</span>}
            {m.extra && <span>{m.extra}</span>}
          </div>

          {(m.covered.length > 0 || m.missing.length > 0) && (
            <div className="chips">
              {m.covered.slice(0, 4).map((k) => <span className="kw kw-y" key={`y${k}`}>{k}</span>)}
              {m.missing.slice(0, 2).map((k) => <span className="kw kw-n" key={`n${k}`}>{k}</span>)}
            </div>
          )}

          {err && <div className="jcard-err" role="alert">{err}</div>}

          <div className="jcard-foot">
            {scored && (
              <>
                <button className="act" type="button" disabled={pending} onClick={() => { setGone(true); void act('pass'); }}>
                  <X /> Pass
                </button>
                <button
                  className={`act${saved ? ' on' : ''}`}
                  type="button"
                  disabled={pending}
                  aria-pressed={saved}
                  onClick={() => { const next = !saved; setSaved(next); void act(next ? 'save' : 'unsave'); }}
                >
                  {saved ? <BookmarkCheck /> : <Bookmark />} {saved ? 'Saved' : 'Save'}
                </button>
              </>
            )}
            <Link className="act" href={`/dashboard/jobs/${m.jobId}`}>
              <FileText /> Details
            </Link>
            <ApplyCheck jobId={m.jobId} applyUrl={m.applyUrl} />
          </div>
        </motion.article>
      )}
    </AnimatePresence>
  );
}

/** "Ann Arbor, MI; Chicago, IL; ..." becomes "Ann Arbor, MI +7 more" on a card. */
function shortPlace(place: string | null | undefined): string {
  if (!place) return '';
  const parts = place.split(/\s*[;|\/]\s*|\s+or\s+/).map((x) => x.trim()).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} +${parts.length - 1} more` : place;
}
