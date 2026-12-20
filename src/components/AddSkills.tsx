'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Plus } from 'lucide-react';

/**
 * Missing skills on a job page, each with "I have this". Adding one puts it on
 * the user's resume and scores their matches again. Honest by design: the
 * note says it goes on the resume employers see.
 */
export function AddSkills({ skills }: { skills: string[] }) {
  const router = useRouter();
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  async function add(skill: string) {
    setBusy(skill);
    setErr('');
    const res = await fetch('/api/resume/skill', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ skill }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      const j = res ? await res.json().catch(() => ({})) : {};
      setErr(j.error ?? 'Could not add that. Try again.');
      return;
    }
    setAdded((a) => [...a, skill]);
    router.refresh();
  }

  if (!skills.length) return null;
  return (
    <div className="add-skills">
      <span className="dim">Not found in your resume. Have one? Add it:</span>
      <div className="chips">
        {skills.map((k) => {
          const done = added.includes(k);
          return (
            <button
              key={k}
              type="button"
              className={`kw ${done ? 'kw-y' : 'kw-n'} kw-btn`}
              disabled={done || busy !== null}
              onClick={() => void add(k)}
              title={done ? 'Added to your resume' : `I have ${k}: add it to my resume`}
            >
              {done ? <Check /> : <Plus />} {k}{busy === k ? '…' : ''}
            </button>
          );
        })}
      </div>
      <span className="add-note">Only add skills you really have. They go on the resume employers see, and your scores update.</span>
      {err && <span className="msg-err" role="alert">{err}</span>}
    </div>
  );
}
