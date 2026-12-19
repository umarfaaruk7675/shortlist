'use client';

import { useState, useEffect } from 'react';

interface Prefs {
  titles: string[]; regions: string[]; remoteOnly: boolean;
  minMatchScore: number; dailyCap: number; autoApply: boolean;
  tailor: 'off' | 'reword'; maxJobAgeDays: number; excludedCompanies: string[];
}

export function SettingsForm({ initialResume, initialPrefs }: { initialResume: string; initialPrefs: Prefs }) {
  const [resume, setResume] = useState(initialResume);
  const [p, setP] = useState<Prefs>(initialPrefs);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState('');

  // Pick up a résumé dropped on the landing page before signing up, so it
  // never has to be provided twice.
  useEffect(() => {
    if (initialResume) return;
    try {
      const stashed = sessionStorage.getItem('shortlist:resume-draft');
      if (stashed && stashed.length > 100) {
        setResume(stashed);
        setUploadNote('Loaded the résumé you dropped on the home page. Check it looks right, then save.');
        sessionStorage.removeItem('shortlist:resume-draft');
      }
    } catch {
      // storage unavailable; nothing to restore
    }
  }, [initialResume]);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadNote('');
    setState('idle');
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/resume/parse', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? 'Could not read that file');
      setResume(data.text);
      setUploadNote(
        `Read ${data.characters.toLocaleString()} characters and recognised ${data.skillsDetected.length} skills: ` +
        `${data.skillsDetected.slice(0, 12).join(', ')}${data.skillsDetected.length > 12 ? '…' : ''}. ` +
        `Check the text below looks right, then save.`
      );
    } catch (err) {
      setState('error');
      setMsg(err instanceof Error ? err.message : 'Could not read that file');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('saving'); setMsg('');
    try {
      const res = await fetch('/api/resume', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ resume: { label: 'Default', text: resume }, preferences: p }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? 'Could not save');
      setState('saved');
      setMsg(body.message ?? 'Saved.');
    } catch (err) {
      setState('error');
      setMsg(err instanceof Error ? err.message : 'Could not save');
    }
  }

  return (
    <form onSubmit={save}>
      {state === 'error' && <div className="msg err">{msg}</div>}
      {state === 'saved' && <div className="msg ok">{msg}</div>}

      <div className="card" style={{ marginBottom: 15 }}>
        <div className="ch"><h2>Your résumé</h2><span>PDF · DOCX · TEXT</span></div>
        <div style={{ padding: 15 }}>
          <div className="uploader">
            <label className="uploadbtn">
              <input type="file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={onFile} disabled={uploading} />
              {uploading ? 'Reading…' : 'Upload a file'}
            </label>
            <span className="uploadhint">PDF, Word .docx or plain text, up to 5 MB — or paste below</span>
          </div>
          {uploadNote && <div className="msg ok" style={{ marginTop: 12 }}>{uploadNote}</div>}

          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="resume">Résumé text</label>
            <textarea
              id="resume" value={resume} onChange={(e) => setResume(e.target.value)}
              placeholder="Paste the full text of your résumé — roles, dates, bullets and skills."
              style={{ minHeight: 230 }}
            />
            <p className="hint">
              This is the only thing Shortlist is allowed to claim about you. Tailoring re-words and
              re-orders what is here; a generated résumé containing a skill that is not in this text
              is rejected before it can be sent.
            </p>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 15 }}>
        <div className="ch"><h2>What to look for</h2><span>FILTERS</span></div>
        <div style={{ padding: 15 }}>
          <div className="grid2">
            <div className="field">
              <label htmlFor="titles">Job titles</label>
              <input id="titles" type="text" defaultValue={p.titles.join(', ')}
                onChange={(e) => setP({ ...p, titles: list(e.target.value) })}
                placeholder="qa engineer, sdet, automation" />
              <p className="hint">Comma separated. Matched against the posting title.</p>
            </div>
            <div className="field">
              <label htmlFor="regions">Locations</label>
              <input id="regions" type="text" defaultValue={p.regions.join(', ')}
                onChange={(e) => setP({ ...p, regions: list(e.target.value) })}
                placeholder="india, remote, singapore" />
              <p className="hint">Remote roles always pass, whatever you put here.</p>
            </div>
          </div>
          <div className="grid2">
            <div className="field">
              <label htmlFor="age">Only jobs posted in the last (days)</label>
              <input id="age" type="number" min={1} max={60} value={p.maxJobAgeDays}
                onChange={(e) => setP({ ...p, maxJobAgeDays: Number(e.target.value) })} />
            </div>
            <div className="field">
              <label htmlFor="excl">Companies to skip</label>
              <input id="excl" type="text" defaultValue={p.excludedCompanies.join(', ')}
                onChange={(e) => setP({ ...p, excludedCompanies: list(e.target.value) })}
                placeholder="current employer, agencies" />
            </div>
          </div>
          <div className="field">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 500 }}>
              <input type="checkbox" checked={p.remoteOnly} style={{ width: 'auto' }}
                onChange={(e) => setP({ ...p, remoteOnly: e.target.checked })} />
              Remote roles only
            </label>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 15 }}>
        <div className="ch"><h2>Applying</h2><span>AUTOMATION</span></div>
        <div style={{ padding: 15 }}>
          <div className="grid2">
            <div className="field">
              <label htmlFor="score">Auto-apply at or above this match score</label>
              <input id="score" type="number" min={0} max={100} value={p.minMatchScore}
                onChange={(e) => setP({ ...p, minMatchScore: Number(e.target.value) })} />
              <p className="hint">
                Below this, a match is shown but not sent. An unmet hard requirement holds an
                application back even above the threshold.
              </p>
            </div>
            <div className="field">
              <label htmlFor="cap">Most applications per day</label>
              <input id="cap" type="number" min={0} max={200} value={p.dailyCap}
                onChange={(e) => setP({ ...p, dailyCap: Number(e.target.value) })} />
              <p className="hint">Enforced when work is claimed, so a retry cannot exceed it.</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="tailor">Résumé tailoring</label>
            <select id="tailor" value={p.tailor}
              onChange={(e) => setP({ ...p, tailor: e.target.value as 'off' | 'reword' })}>
              <option value="reword">Re-word my real experience for each job</option>
              <option value="off">Off — send my résumé exactly as written</option>
            </select>
            <p className="hint">There is no mode that adds experience you do not have.</p>
          </div>
          <div className="field">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 500 }}>
              <input type="checkbox" checked={p.autoApply} style={{ width: 'auto' }}
                onChange={(e) => setP({ ...p, autoApply: e.target.checked })} />
              Apply automatically, without asking me each time
            </label>
            <p className="hint">Off by default. With it off, matches queue up for you to send.</p>
          </div>
        </div>
      </div>

      <button className="btn b-acc" type="submit" disabled={state === 'saving'}>
        {state === 'saving' ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
