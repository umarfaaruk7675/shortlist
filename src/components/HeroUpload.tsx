'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';

const STASH_KEY = 'shortlist:resume-draft';

/**
 * Resume drop zone in the hero.
 *
 * Lets someone see what Shortlist makes of their resume before they create an
 * account. The parsed text is held in sessionStorage and picked up by the
 * settings page after sign-up, so nothing has to be pasted twice.
 *
 * sessionStorage, not localStorage: a resume is personal, and it should not
 * outlive the tab on what might be a shared computer.
 */
export function HeroUpload() {
  const router = useRouter();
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
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? 'Could not read that file');

      try {
        sessionStorage.setItem(STASH_KEY, data.text);
      } catch {
        // Private browsing can refuse storage. The preview still works; the
        // user just pastes again after signing up.
      }
      setSkills(data.skills ?? []);
      setJobs(typeof data.matchingJobs === 'number' ? data.matchingJobs : null);
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file');
      setState('error');
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handle(f);
  }

  if (state === 'done') {
    return (
      <div className="dropzone done">
        <p className="dz-title">Read your resume — {skills.length} skills recognised</p>
        <div className="dz-skills">
          {skills.slice(0, 14).map((s) => <span className="kw kw-y" key={s}>{s}</span>)}
          {skills.length > 14 && <span className="kw">+{skills.length - 14} more</span>}
        </div>
        {jobs !== null && jobs > 0 && (
          <p className="dz-note">
            About <strong>{jobs.toLocaleString()}</strong> live roles mention {skills[0]}.
          </p>
        )}
        <button className="btn b-acc wide" onClick={() => router.push('/login?next=/dashboard/settings')}>
          Create an account to score these
        </button>
        <button className="linkish" style={{ marginTop: 10 }} onClick={() => { setState('idle'); setSkills([]); }}>
          Use a different file
        </button>
      </div>
    );
  }

  return (
    <div
      className={`dropzone${dragging ? ' dragging' : ''}${state === 'error' ? ' bad' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
    >
      <input
        ref={inputRef} type="file" hidden
        accept=".pdf,.docx,.txt,.md,application/pdf"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); e.target.value = ''; }}
      />
      <span className="dz-icon" aria-hidden="true">↑</span>
      {state === 'reading' ? (
        <p className="dz-title">Reading your resume…</p>
      ) : (
        <>
          <p className="dz-title">Drop your resume here, or <u>browse</u></p>
          <p className="dz-sub">PDF, Word or text, up to 5 MB</p>
        </>
      )}
      {state === 'error' && <p className="dz-err">{error}</p>}
      <p className="dz-fine">Nothing is saved until you create an account.</p>
    </div>
  );
}
