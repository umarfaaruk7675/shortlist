'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, CircleCheck, Upload } from 'lucide-react';
import { EASE } from '@/components/motion';

export const STASH_KEY = 'shortlist:resume-draft';

/**
 * Resume drop zone in the hero.
 *
 * Lets someone see what Shortlist makes of their resume before they create an
 * account. The parsed text is held in sessionStorage and picked up by
 * onboarding after sign-up, so nothing has to be uploaded twice.
 *
 * sessionStorage, not localStorage: a resume is personal, and it should not
 * outlive the tab on what might be a shared computer.
 */
export function HeroUpload() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'idle' | 'reading' | 'done' | 'error'>('idle');
  const [dragging, setDragging] = useState(false);
  const [skills, setSkills] = useState<string[]>([]);
  const [jobs, setJobs] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function handle(file: File) {
    setState('reading');
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/resume/preview', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? 'Could not read that file');

      try {
        sessionStorage.setItem(STASH_KEY, data.text);
      } catch {
        // Private browsing can refuse storage. The preview still works; the
        // user just uploads again after signing up.
      }
      setSkills(data.skills ?? []);
      setJobs(typeof data.matchingJobs === 'number' ? data.matchingJobs : null);
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file');
      setState('error');
    }
  }

  function open() {
    if (state !== 'reading') inputRef.current?.click();
  }

  return (
    <div className="try">
      <input
        ref={inputRef} type="file" hidden
        accept=".pdf,.docx,.txt,.md,application/pdf"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void handle(f); e.target.value = ''; }}
      />
      <AnimatePresence mode="wait" initial={false}>
        {state === 'done' ? (
          <motion.div
            key="done"
            className="try-done"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <h3><CircleCheck /> Read your resume: {skills.length} skills recognised</h3>
            <motion.div
              className="chips"
              initial="hidden"
              animate="show"
              variants={{ hidden: {}, show: { transition: { staggerChildren: 0.035 } } }}
            >
              {skills.slice(0, 14).map((s) => (
                <motion.span
                  key={s}
                  className="kw kw-y"
                  variants={{ hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } }}
                >{s}</motion.span>
              ))}
              {skills.length > 14 && <span className="kw">+{skills.length - 14} more</span>}
            </motion.div>
            {jobs !== null && jobs > 0 && skills[0] && (
              <p>About <strong>{jobs.toLocaleString()}</strong> live roles mention {skills[0]}.</p>
            )}
            <div className="row">
              <Link className="btn btn-accent" href="/login?mode=signup&next=/onboarding">
                Create an account to score these <ArrowRight className="arrow" />
              </Link>
              <button className="btn btn-quiet" type="button" onClick={() => { setState('idle'); setSkills([]); }}>
                Use a different file
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="drop"
            className={`drop${dragging ? ' dragging' : ''}${state === 'error' ? ' bad' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handle(f);
            }}
            onClick={open}
            role="button"
            tabIndex={0}
            aria-busy={state === 'reading'}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <span className="drop-icon" aria-hidden="true">
              {state === 'reading' ? <span className="spin" /> : <Upload />}
            </span>
            {state === 'reading' ? (
              <p className="drop-title">Reading your resume…</p>
            ) : (
              <>
                <p className="drop-title">Drop your resume to try it, or <u>browse</u></p>
                <p className="drop-sub">PDF, Word or text, up to 5 MB. Nothing is saved until you sign up.</p>
              </>
            )}
            {state === 'error' && <p className="drop-err">{error}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
