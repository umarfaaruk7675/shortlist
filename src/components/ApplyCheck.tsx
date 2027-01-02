'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowUpRight, Check, CheckCircle2, Plus, X, XCircle } from 'lucide-react';
import { findExtension, openForm } from '@/lib/extension-client';
import { EASE } from '@/components/motion';

interface Fit {
  title: string;
  company: string;
  applyUrl: string;
  closed: boolean;
  threshold: number;
  /** The worker knows this form. */
  canFill?: boolean;
  verdict: 'good' | 'partial' | 'poor' | 'review' | 'no_resume' | 'unknown';
  asks?: string[];
  score?: number;
  yearsRequired?: number | null;
  candidateYears?: number | null;
  caps?: string[];
  must?: Array<{ skill: string; have: boolean }>;
  nice?: Array<{ skill: string; have: boolean }>;
  notes?: string[];
}

const VERDICT = {
  good: { icon: CheckCircle2, tone: 'ok', title: 'You are a good fit', text: 'Your resume covers what this role asks for.' },
  partial: { icon: AlertTriangle, tone: 'warn', title: 'Partly a fit', text: 'You have some of what this role asks for. See what is missing below.' },
  poor: { icon: XCircle, tone: 'stop', title: 'Not a strong fit yet', text: 'This role asks for more than your resume shows today.' },
  review: { icon: AlertTriangle, tone: 'warn', title: 'Check the requirements yourself', text: 'This posting does not name skills we can compare with your resume. Here is what it asks for.' },
  no_resume: { icon: AlertTriangle, tone: 'warn', title: 'Add a resume first', text: 'We need your resume to check the fit.' },
  unknown: { icon: AlertTriangle, tone: 'warn', title: 'Could not check this one', text: 'The posting has no description to compare against.' },
} as const;

/**
 * Apply, with a check first. Pressing Apply scores this job against the
 * user's resume; a good fit goes straight to the employer's site, anything
 * else opens a breakdown of what the role asks for, what the resume has,
 * and an honest way to add skills the resume is missing.
 */
export function ApplyCheck({ jobId, applyUrl, className = 'act go', label = 'Apply' }: {
  jobId: string; applyUrl: string; className?: string; label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fit, setFit] = useState<Fit | null>(null);
  const [err, setErr] = useState('');
  const [auto, setAuto] = useState<'idle' | 'busy' | 'missing' | 'opened' | 'kept'>('idle');
  const [autoErr, setAutoErr] = useState('');
  const [mounted, setMounted] = useState(false);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  const check = useCallback(async () => {
    setErr('');
    const res = await fetch(`/api/fit?job=${jobId}`).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (!res?.ok || !j) { setErr(j?.error ?? 'Could not check this job. You can still apply.'); return; }
    setFit(j as Fit);
    // The list behind still shows the older number.
    if (j.rescored) router.refresh();
  }, [jobId, router]);

  /** Straight to the filled-in form in this browser. */
  async function inBrowser() {
    setAuto('busy'); setAutoErr('');
    if ((await findExtension()) === null) { setAuto('missing'); return; }
    const j = await add(true);
    if (!j) return;
    const problem = await openForm(j.id);
    if (problem) { setAuto('idle'); setAutoErr(problem); return; }
    setAuto('opened'); router.refresh();
  }

  /** From a phone, or before installing the extension: keep it for later. */
  async function forLater() { setAuto('busy'); setAutoErr(''); if (await add(true)) { setAuto('kept'); router.refresh(); } }

  async function add(browser: boolean): Promise<{ id: string } | null> {
    const res = await fetch('/api/auto/one', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jobId, browser }) }).catch(() => null);
    const j = res ? await res.json().catch(() => null) : null;
    if (res?.ok && j?.id) return j as { id: string };
    setAuto('idle'); setAutoErr(j?.error ?? 'Could not add that job. Try again.');
    return null;
  }

  function start() {
    setOpen(true); setAuto('idle'); setAutoErr('');
    setFit(null);
    void check();
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);

  const v = fit ? VERDICT[fit.verdict] : null;
  const missing = fit ? [...(fit.must ?? []), ...(fit.nice ?? [])].filter((k) => !k.have) : [];

  return (
    <>
      <button type="button" className={className} onClick={start}>
        {label} <ArrowUpRight />
      </button>
      {mounted && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
              <motion.div
                className="modal fit-modal" role="dialog" aria-modal="true" aria-labelledby={`fit-${jobId}`}
                initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16, scale: 0.98 }}
                transition={{ duration: 0.35, ease: EASE }}
                onClick={(e) => e.stopPropagation()}
              >
                <button type="button" className="modal-x" onClick={() => setOpen(false)} aria-label="Close"><X /></button>

                {!fit && !err && (
                  <div className="fit-loading"><span className="spin" /> Checking how well you fit this role…</div>
                )}
                {err && (
                  <>
                    <p className="msg-err">{err}</p>
                    <div className="modal-foot">
                      <a className="btn btn-primary" href={applyUrl} target="_blank" rel="noopener noreferrer nofollow">Apply anyway <ArrowUpRight /></a>
                    </div>
                  </>
                )}

                {fit && v && (
                  <>
                    <p className="fit-co">{fit.company}</p>
                    <h2 id={`fit-${jobId}`}>{fit.title}</h2>

                    <div className={`fit-verdict ${v.tone}`}>
                      <v.icon />
                      <div>
                        <b>{v.title}{typeof fit.score === 'number' && fit.verdict !== 'review' && ` · ${fit.score}% match`}</b>
                        <span>{v.text}</span>
                      </div>
                    </div>

                    {fit.yearsRequired != null && (
                      <Row ok={(fit.candidateYears ?? 0) + 0.5 >= fit.yearsRequired}>
                        Experience: asks for {fit.yearsRequired}+ years, your resume shows about {fit.candidateYears ?? 0}
                      </Row>
                    )}
                    {(fit.caps ?? []).filter((c) => /senior or lead/.test(c)).map((c) => (
                      <Row key={c} ok={false}>This is a senior or lead role</Row>
                    ))}
                    {(fit.notes ?? []).map((n) => <Row key={n} ok={false}>{n}</Row>)}

                    {(fit.must?.length ?? 0) > 0 && (
                      <section className="fit-sec">
                        <h3>Must have</h3>
                        <ul className="fit-list">{fit.must!.map((k) => <li key={k.skill} className={k.have ? 'y' : 'n'}>{k.have ? <Check /> : <X />}{k.skill}</li>)}</ul>
                      </section>
                    )}
                    {(fit.nice?.length ?? 0) > 0 && (
                      <section className="fit-sec">
                        <h3>Nice to have</h3>
                        <ul className="fit-list">{fit.nice!.map((k) => <li key={k.skill} className={k.have ? 'y' : 'n'}>{k.have ? <Check /> : <X />}{k.skill}</li>)}</ul>
                      </section>
                    )}

                    {(fit.asks?.length ?? 0) > 0 && (
                      <section className="fit-sec">
                        <h3>What the posting asks for</h3>
                        <ul className="fit-asks">{fit.asks!.slice(0, (fit.must?.length ?? 0) + (fit.nice?.length ?? 0) > 0 ? 5 : 8).map((a, i) => <li key={i}>{a}</li>)}</ul>
                      </section>
                    )}

                    {missing.length > 0 && fit.verdict !== 'no_resume' && (
                      <AddMissing skills={missing.map((k) => k.skill)} onAdded={() => { void check(); router.refresh(); }} />
                    )}

                    <div className="modal-foot">
                      {fit.closed ? (
                        <p className="msg-err">This posting has closed.</p>
                      ) : fit.verdict === 'no_resume' ? (
                        <a className="btn btn-primary" href="/dashboard/settings#resume">Add my resume</a>
                      ) : (
                        <>
                          {autoErr && <p className="msg-err" role="alert">{autoErr}</p>}
                          {auto === 'opened' && <p className="hint" role="status">The form is open in a new tab, filled in. Check it there and press Submit.</p>}
                          {auto === 'kept' && <p className="hint" role="status">Kept in your <a className="link" href="/dashboard/applications">Tracker</a>. Finish it there from a computer.</p>}
                          {auto === 'missing' && (
                            <p className="hint" role="status">
                              To fill it in for you we need the free Shortliz extension, in Chrome on a computer. <a className="link" href="/dashboard/extension">Get it</a>{' or '}
                              <button type="button" className="link" onClick={() => void forLater()}>keep this job for later</button>
                            </p>
                          )}
                          <a className="btn btn-quiet" href={`/dashboard/jobs/${jobId}`}>Full description</a>
                          {fit.canFill && !['opened', 'kept'].includes(auto) && (
                            <button type="button" className="btn btn-primary" disabled={auto === 'busy'} onClick={() => void inBrowser()}>{auto === 'busy' ? 'Opening…' : 'Fill it in for me'}</button>
                          )}
                          <a
                            className={`btn ${fit.verdict === 'good' && !fit.canFill ? 'btn-accent' : 'btn-ghost'}`}
                            href={fit.applyUrl} target="_blank" rel="noopener noreferrer nofollow"
                            onClick={() => setOpen(false)}
                          >
                            {fit.applyUrl.startsWith('mailto:')
                              ? (fit.verdict === 'good' ? 'Email your resume to HR' : 'Email HR anyway')
                              : fit.verdict === 'good' ? `Apply on ${fit.company}'s site` : 'Apply anyway'} <ArrowUpRight />
                          </a>
                        </>
                      )}
                    </div>
                  </>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}

function Row({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <p className={`fit-row ${ok ? 'y' : 'n'}`}>{ok ? <Check /> : <X />}<span>{children}</span></p>;
}

/** Missing skills with "I have this", plus an optional note of where it was used. */
export function AddMissing({ skills, onAdded }: { skills: string[]; onAdded?: () => void }) {
  const router = useRouter();
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [err, setErr] = useState('');

  async function save() {
    if (!pick) return;
    setBusy(true); setErr('');
    const res = await fetch('/api/resume/skill', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skill: pick, note }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { const j = res ? await res.json().catch(() => ({})) : {}; setErr(j.error ?? 'Could not add that.'); return; }
    setDone((d) => [...d, pick]); setPick(null); setNote(''); if (onAdded) onAdded(); else router.refresh();
  }

  return (
    <section className="fit-sec fit-add">
      <h3>Have any of these? Add them</h3>
      <p className="hint">Resumes get out of date. If you really have a skill, add it with where you used it (a project, job or course). It goes on the resume employers see.</p>
      <div className="chips">
        {skills.map((s) => {
          const added = done.includes(s);
          return (
            <button key={s} type="button" disabled={added || busy}
              className={`kw kw-btn ${added ? 'kw-y' : pick === s ? 'kw-pick' : 'kw-n'}`}
              onClick={() => setPick(pick === s ? null : s)}
            >{added ? <Check /> : <Plus />} {s}</button>
          );
        })}
      </div>
      {pick && (
        <div className="fit-note">
          <label className="label" htmlFor="fit-note">Where did you use {pick}? <span className="req">required</span></label>
          <div className="inline-add">
            <input id="fit-note" className="input" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. final year project, internship at Acme" required minLength={3} />
            <button type="button" className="btn btn-primary" disabled={busy || note.trim().length < 3} onClick={() => void save()}>{busy ? 'Adding…' : `Add ${pick}`}</button>
          </div>
        </div>
      )}
      {err && <p className="msg-err" role="alert">{err}</p>}
    </section>
  );
}
