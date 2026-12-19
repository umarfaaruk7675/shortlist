'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COUNTRIES } from '@/lib/countries';

export interface PrefSeed {
  titles: string[];
  regions: string[];
  levels: string[];
  remoteOnly: boolean;
  minMatchScore: number;
  dailyCap: number;
  autoApply: boolean;
  tailor: 'off' | 'reword';
  maxJobAgeDays: number;
  excludedCompanies: string[];
}

const LEVELS = [
  { id: 'internship', label: 'Internship' },
  { id: 'entry', label: 'Entry level' },
  { id: 'mid', label: 'Mid level' },
  { id: 'experienced', label: 'Experienced' },
];

export function AutoApplyForm({ seed }: { seed: PrefSeed }) {
  const router = useRouter();
  const [p, setP] = useState(seed);
  const [titleDraft, setTitleDraft] = useState('');
  const [excludeDraft, setExcludeDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function addTitle() {
    const t = titleDraft.trim();
    if (!t || p.titles.includes(t) || p.titles.length >= 12) return setTitleDraft('');
    setP((s) => ({ ...s, titles: [...s.titles, t] }));
    setTitleDraft('');
  }

  function addExclude() {
    const t = excludeDraft.trim();
    if (!t || p.excludedCompanies.includes(t)) return setExcludeDraft('');
    setP((s) => ({ ...s, excludedCompanies: [...s.excludedCompanies, t] }));
    setExcludeDraft('');
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(p),
      });
      const json = await res.json();
      setMsg(res.ok ? { ok: true, text: 'Saved. The next run uses these.' } : { ok: false, text: json.error ?? 'Could not save.' });
      if (res.ok) router.refresh();
    } catch {
      setMsg({ ok: false, text: 'Save failed. Check your connection.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="autowrap">
      <div className="card autopanel">
        <div className="ch"><h2>What to look for</h2></div>
        <div className="autobody">
          <label className="ob-lab">Job titles</label>
          <div className="ob-tags">
            {p.titles.map((t) => (
              <span className="ob-tag" key={t}>
                {t}
                <button type="button" onClick={() => setP((s) => ({ ...s, titles: s.titles.filter((x) => x !== t) }))} aria-label={`Remove ${t}`}>×</button>
              </span>
            ))}
            {p.titles.length === 0 && <span className="ob-none">No titles — nothing will be scored.</span>}
          </div>
          <div className="ob-add">
            <input
              type="text"
              className="ob-in"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTitle(); } }}
              placeholder="QA Automation Engineer"
            />
            <button className="btn-ctl" type="button" onClick={addTitle} disabled={!titleDraft.trim()}>Add</button>
          </div>

          <label className="ob-lab">Countries</label>
          <div className="ob-tags">
            {p.regions.map((r) => (
              <span className="ob-tag" key={r}>
                {r}
                <button type="button" onClick={() => setP((s) => ({ ...s, regions: s.regions.filter((x) => x !== r) }))} aria-label={`Remove ${r}`}>×</button>
              </span>
            ))}
          </div>
          <select
            className="ob-in"
            value=""
            onChange={(e) => { const v = e.target.value; if (v && !p.regions.includes(v)) setP((s) => ({ ...s, regions: [...s.regions, v] })); }}
          >
            <option value="">Add a country…</option>
            {COUNTRIES.filter((c) => !p.regions.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          <label className="ob-lab">Level</label>
          <div className="ob-levels">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                className={p.levels.includes(l.id) ? 'on' : ''}
                onClick={() => setP((s) => ({ ...s, levels: s.levels.includes(l.id) ? s.levels.filter((x) => x !== l.id) : [...s.levels, l.id] }))}
              >{l.label}</button>
            ))}
          </div>

          <label className="ob-check">
            <input type="checkbox" checked={p.remoteOnly} onChange={(e) => setP((s) => ({ ...s, remoteOnly: e.target.checked }))} />
            Remote roles only
          </label>

          <label className="ob-lab">Never apply to</label>
          <div className="ob-tags">
            {p.excludedCompanies.map((c) => (
              <span className="ob-tag" key={c}>
                {c}
                <button type="button" onClick={() => setP((s) => ({ ...s, excludedCompanies: s.excludedCompanies.filter((x) => x !== c) }))} aria-label={`Remove ${c}`}>×</button>
              </span>
            ))}
            {p.excludedCompanies.length === 0 && <span className="ob-none">Nothing excluded.</span>}
          </div>
          <div className="ob-add">
            <input
              type="text"
              className="ob-in"
              value={excludeDraft}
              onChange={(e) => setExcludeDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExclude(); } }}
              placeholder="A current employer, say"
            />
            <button className="btn-ctl" type="button" onClick={addExclude} disabled={!excludeDraft.trim()}>Add</button>
          </div>
        </div>
      </div>

      <div className="autoside">
        <div className="card">
          <div className="ch"><h2>Thresholds</h2></div>
          <div className="autobody">
            <label className="ob-lab">Minimum match score — {p.minMatchScore}</label>
            <input
              className="rangein"
              type="range" min={0} max={100} step={5}
              value={p.minMatchScore}
              onChange={(e) => setP((s) => ({ ...s, minMatchScore: Number(e.target.value) }))}
            />
            <p className="ob-fine">Below this, a job is scored but never queued.</p>

            <label className="ob-lab">Daily cap — {p.dailyCap} a day</label>
            <input
              className="rangein"
              type="range" min={0} max={50} step={1}
              value={p.dailyCap}
              onChange={(e) => setP((s) => ({ ...s, dailyCap: Number(e.target.value) }))}
            />

            <label className="ob-lab">Only jobs posted within</label>
            <select
              className="ob-in"
              value={String(p.maxJobAgeDays)}
              onChange={(e) => setP((s) => ({ ...s, maxJobAgeDays: Number(e.target.value) }))}
            >
              <option value="3">3 days</option>
              <option value="7">7 days</option>
              <option value="14">14 days</option>
              <option value="30">30 days</option>
            </select>

            <label className="ob-lab">Resume tailoring</label>
            <select
              className="ob-in"
              value={p.tailor}
              onChange={(e) => setP((s) => ({ ...s, tailor: e.target.value as 'off' | 'reword' }))}
            >
              <option value="reword">Reword to match the posting</option>
              <option value="off">Send it unchanged</option>
            </select>
            <p className="ob-fine">
              Rewording only resurfaces skills already in your resume. Anything invented is
              rejected by a check before it could be sent.
            </p>

            <label className="ob-check">
              <input type="checkbox" checked={p.autoApply} onChange={(e) => setP((s) => ({ ...s, autoApply: e.target.checked }))} />
              Queue matches automatically
            </label>
          </div>
        </div>

        <div className="card">
          <div className="ch"><h2>Runs</h2></div>
          <div className="autobody">
            <div className="runrow"><b>Job ingest</b><span>01:20 UTC, daily</span></div>
            <div className="runrow"><b>Scoring</b><span>01:50 UTC, daily</span></div>
            <p className="ob-fine">
              One run a day is the limit on the free hosting plan. More frequent runs need
              a paid plan — nothing in the code stops it.
            </p>
          </div>
        </div>
      </div>

      <div className="autosave">
        {msg && <span className={`msg ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</span>}
        <button className="btn-pill solid" type="button" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save filters'}
        </button>
      </div>
    </div>
  );
}
