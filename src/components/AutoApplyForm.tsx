'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { Info, X, Zap } from 'lucide-react';
import { COUNTRIES } from '@/lib/countries';
import { FadeIn } from '@/components/motion';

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
  jobAlerts: boolean;
}

const LEVELS = [
  { id: 'internship', label: 'Internship' },
  { id: 'entry', label: 'Entry level' },
  { id: 'mid', label: 'Mid level' },
  { id: 'experienced', label: 'Experienced' },
];

function Tags({ items, onRemove, empty }: { items: string[]; onRemove: (v: string) => void; empty?: string }) {
  if (items.length === 0) return empty ? <p className="fine" style={{ marginBottom: 8 }}>{empty}</p> : null;
  return (
    <div className="tags">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.span
            className="tag"
            key={t}
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.18 }}
          >
            {t}
            <button type="button" onClick={() => onRemove(t)} aria-label={`Remove ${t}`}><X /></button>
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}

/**
 * Job preferences and auto apply share one saved record. "search" shows what
 * to look for (Browse jobs), "auto" shows auto apply settings (Profile).
 * Saving always sends every field, so neither view resets the other.
 */
export function AutoApplyForm({ seed, mode = 'all' }: { seed: PrefSeed; mode?: 'all' | 'search' | 'auto' }) {
  const showSearch = mode !== 'auto';
  const showAuto = mode !== 'search';
  const router = useRouter();
  const [p, setP] = useState(seed);
  const [titleDraft, setTitleDraft] = useState('');
  const [excludeDraft, setExcludeDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok
        ? { ok: true, text: typeof json.matches === 'number' && json.matches > 0 ? `Saved. ${json.matches} new matches found.` : 'Saved. New jobs are checked every few hours.' }
        : { ok: false, text: json.error ?? 'Could not save.' });
      if (res.ok) {
        router.refresh();
        // On Browse jobs the form sits in a collapsible panel: close it once
        // saved so the updated job list is right there.
        const panel = mode === 'search' ? rootRef.current?.closest('details') : null;
        if (panel) {
          panel.open = false;
          panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          setMsg(null);
        }
      }
    } catch {
      setMsg({ ok: false, text: 'Save failed. Check your connection.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className={mode === 'all' ? 'split' : 'stack'}>
      {showSearch && (
      <FadeIn className="card">
        <div className="card-head"><h2>What to look for</h2></div>
        <div className="card-body">
          <div className="field">
            <label className="label" htmlFor="f-title">Job titles</label>
            <Tags items={p.titles} empty="No titles yet, so nothing will be scored." onRemove={(t) => setP((s) => ({ ...s, titles: s.titles.filter((x) => x !== t) }))} />
            <div className="inline-add">
              <input
                id="f-title" type="text" className="input" value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTitle(); } }}
                placeholder="QA Automation Engineer"
              />
              <button className="btn btn-ghost" type="button" onClick={addTitle} disabled={!titleDraft.trim()}>Add</button>
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="f-country">Countries you will work in</label>
            <Tags items={p.regions} empty="No countries chosen, so jobs from everywhere are shown." onRemove={(r) => setP((s) => ({ ...s, regions: s.regions.filter((x) => x !== r) }))} />
            <select
              id="f-country" className="input" value=""
              onChange={(e) => { const v = e.target.value; if (v && !p.regions.includes(v)) setP((s) => ({ ...s, regions: [...s.regions, v] })); }}
            >
              <option value="">Add a country…</option>
              {COUNTRIES.filter((c) => !p.regions.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <span className="fine">
              Your feed shows jobs in these countries plus remote roles open to them. A role limited to
              another country, like &ldquo;Remote, US only&rdquo;, is left out.
            </span>
          </div>

          <div className="field">
            <span className="label">Level</span>
            <div className="seg">
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={p.levels.includes(l.id)}
                  className={p.levels.includes(l.id) ? 'on' : ''}
                  onClick={() => setP((s) => ({ ...s, levels: s.levels.includes(l.id) ? s.levels.filter((x) => x !== l.id) : [...s.levels, l.id] }))}
                >{l.label}</button>
              ))}
            </div>
          </div>

          <label className="check">
            <input type="checkbox" checked={p.remoteOnly} onChange={(e) => setP((s) => ({ ...s, remoteOnly: e.target.checked }))} />
            Remote roles only
          </label>

          <label className="check">
            <input type="checkbox" checked={p.jobAlerts} onChange={(e) => setP((s) => ({ ...s, jobAlerts: e.target.checked }))} />
            Email me when new matching jobs arrive
          </label>

          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label" htmlFor="f-ex">Never apply to</label>
            <Tags items={p.excludedCompanies} empty="Nothing excluded." onRemove={(c) => setP((s) => ({ ...s, excludedCompanies: s.excludedCompanies.filter((x) => x !== c) }))} />
            <div className="inline-add">
              <input
                id="f-ex" type="text" className="input" value={excludeDraft}
                onChange={(e) => setExcludeDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExclude(); } }}
                placeholder="Your current employer, for example"
              />
              <button className="btn btn-ghost" type="button" onClick={addExclude} disabled={!excludeDraft.trim()}>Add</button>
            </div>
          </div>

          <div className="field" style={{ marginTop: 16, marginBottom: 0 }}>
            <label className="label" htmlFor="f-age">Only jobs posted within</label>
            <select
              id="f-age" className="input" value={String(p.maxJobAgeDays)}
              onChange={(e) => setP((s) => ({ ...s, maxJobAgeDays: Number(e.target.value) }))}
            >
              <option value="3">3 days</option>
              <option value="7">7 days</option>
              <option value="14">14 days</option>
              <option value="30">30 days</option>
            </select>
          </div>
        </div>
      </FadeIn>
      )}

      {showAuto && (
      <div className={mode === 'all' ? 'split-side' : 'stack'}>
        <FadeIn className={`card auto-card${p.autoApply ? ' on' : ''}`} delay={0.03}>
          <div className="card-body">
            <div className="auto-row">
              <span className="auto-icon"><Zap /></span>
              <div>
                <b>Auto apply</b>
                <span>{p.autoApply ? `On · up to ${p.dailyCap} a day` : 'Off · matches wait for you'}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={p.autoApply}
                aria-label="Auto apply"
                className="switch"
                onClick={() => setP((s) => ({ ...s, autoApply: !s.autoApply }))}
              >
                <motion.i layout transition={{ type: 'spring', stiffness: 500, damping: 32 }} />
              </button>
            </div>
            <ul className="auto-rules">
              <li>Only roles scoring {p.minMatchScore} or more</li>
              <li>Only when you meet every hard requirement</li>
              <li>Never more than {p.dailyCap} a day, best matches first</li>
              <li>Only in your countries, or remote and open to you</li>
              <li>You get one email after each run with every job sent</li>
            </ul>
            <AnimatePresence initial={false}>
              {p.autoApply && (
                <motion.p
                  className="auto-note"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <Info /> After each run, matching roles are filled in and sent on Greenhouse, Lever and Ashby
                  forms. Anything it cannot answer honestly, or a form that needs a login or a human check,
                  lands in your Tracker under Needs you.
                </motion.p>
              )}
            </AnimatePresence>
            {p.autoApply && p.titles.length === 0 && (
              <p className="msg msg-err" style={{ marginTop: 12 }}>Add at least one job title, or nothing will be lined up.</p>
            )}
          </div>
        </FadeIn>

        <FadeIn className="card" delay={0.06}>
          <div className="card-head"><h2>Thresholds</h2></div>
          <div className="card-body">
            <div className="field">
              <label className="label" htmlFor="f-min">Minimum match score <span className="opt">{p.minMatchScore}</span></label>
              <input
                id="f-min" className="range" type="range" min={0} max={100} step={5}
                value={p.minMatchScore}
                onChange={(e) => setP((s) => ({ ...s, minMatchScore: Number(e.target.value) }))}
              />
              <span className="fine">Below this, a job is scored but never queued.</span>
            </div>

            <div className="field">
              <label className="label" htmlFor="f-cap">Daily cap <span className="opt">{p.dailyCap} a day</span></label>
              <input
                id="f-cap" className="range" type="range" min={1} max={50} step={1}
                value={p.dailyCap}
                onChange={(e) => setP((s) => ({ ...s, dailyCap: Number(e.target.value) }))}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label className="label" htmlFor="f-tailor">Resume tailoring</label>
              <select
                id="f-tailor" className="input" value={p.tailor}
                onChange={(e) => setP((s) => ({ ...s, tailor: e.target.value as 'off' | 'reword' }))}
              >
                <option value="reword">Reword to match the posting</option>
                <option value="off">Send it unchanged</option>
              </select>
              <span className="fine">Rewording only resurfaces skills already in your resume.</span>
            </div>

          </div>
        </FadeIn>

        <FadeIn className="card" delay={0.12}>
          <div className="card-head"><h2>Daily runs</h2></div>
          <div className="card-body">
            <div className="runrow"><b>New jobs and scoring</b><span>every 4 hours</span></div>
            <div className="runrow"><b>Sending applications</b><span>every 2 hours</span></div>
            <div className="runrow"><b>After you save</b><span>instantly</span></div>
          </div>
        </FadeIn>
      </div>
      )}

      <div className="savebar">
        <AnimatePresence>
          {msg && (
            <motion.span
              className={`msg ${msg.ok ? 'msg-ok' : 'msg-err'}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
            >
              {msg.text}
            </motion.span>
          )}
        </AnimatePresence>
        <button className="btn btn-primary" type="button" onClick={save} disabled={busy}>
          {busy ? 'Saving and scoring…' : mode === 'auto' ? 'Save auto apply' : mode === 'search' ? 'Save and update jobs' : 'Save filters'}
        </button>
      </div>
    </div>
  );
}
