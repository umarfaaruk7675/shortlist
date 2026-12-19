'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { COUNTRIES, AUTH_BASIS } from '@/lib/countries';

type Tri = boolean | null;

interface WorkCountry {
  country: string;
  authorized: Tri;
  needsSponsorship: Tri;
  basis: string;
}

export interface OnboardingSeed {
  fullName: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  expectedSalary: string;
  citizenship: string[];
  workCountries: WorkCountry[];
  answers: Record<string, string>;
  titles: string[];
  levels: string[];
  remoteOnly: boolean;
  hasResume: boolean;
}

const LEVELS = [
  { id: 'internship', label: 'Internship' },
  { id: 'entry', label: 'Entry level' },
  { id: 'mid', label: 'Mid level' },
  { id: 'experienced', label: 'Experienced' },
];

/** The questions application forms ask over and over. Answer once here. */
const PREF_QUESTIONS = [
  { id: 'inPerson', q: 'Open to in-person work?', opts: ['Yes', 'No'] },
  { id: 'relocate', q: 'Willing to relocate?', opts: ['Yes', 'No'] },
  { id: 'startNow', q: 'Can you start immediately?', opts: ['Yes', 'No'] },
  { id: 'transport', q: 'Reliable transportation?', opts: ['Yes', 'No'] },
  {
    id: 'accommodations',
    q: 'Need workplace accommodations?',
    hint: 'Employers must ask. You never have to answer.',
    opts: ['Yes', 'No', 'Prefer not to say'],
  },
];

export function Onboarding({ seed }: { seed: OnboardingSeed }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // resume
  const [resumeText, setResumeText] = useState('');
  const [fileName, setFileName] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // the rest
  const [f, setF] = useState({
    fullName: seed.fullName,
    phone: seed.phone,
    addressLine: seed.addressLine,
    city: seed.city,
    state: seed.state,
    postalCode: seed.postalCode,
    country: seed.country,
    expectedSalary: seed.expectedSalary,
  });
  const [citizenship, setCitizenship] = useState<string[]>(seed.citizenship);
  const [workCountries, setWorkCountries] = useState<WorkCountry[]>(seed.workCountries);
  const [answers, setAnswers] = useState<Record<string, string>>(seed.answers);
  const [titles, setTitles] = useState<string[]>(seed.titles);
  const [titleDraft, setTitleDraft] = useState('');
  const [levels, setLevels] = useState<string[]>(seed.levels);
  const [remoteOnly, setRemoteOnly] = useState(seed.remoteOnly);
  const [showMore, setShowMore] = useState(false);

  // A resume stashed by the landing-page drop zone follows the user in.
  useEffect(() => {
    try {
      const stash = sessionStorage.getItem('shortlist:resume-draft');
      if (stash && stash.length >= 120) {
        setResumeText(stash);
        setFileName('from the home page');
      }
    } catch { /* private mode */ }
  }, []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const takeFile = useCallback(async (file: File) => {
    setErr('');
    setParsing(true);
    setFileName(file.name);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/resume/parse', { method: 'POST', body });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? 'Could not read that file.');
        setFileName('');
      } else {
        setResumeText(json.text);
        setSkills(json.skillsDetected ?? []);
      }
    } catch {
      setErr('Upload failed. Check your connection and try again.');
      setFileName('');
    } finally {
      setParsing(false);
    }
  }, []);

  function addWorkCountry(name: string) {
    if (!name) return;
    setWorkCountries((cs) =>
      cs.some((c) => c.country === name)
        ? cs
        : [...cs, { country: name, authorized: null, needsSponsorship: null, basis: '' }]
    );
  }

  function patchCountry(name: string, patch: Partial<WorkCountry>) {
    setWorkCountries((cs) => cs.map((c) => (c.country === name ? { ...c, ...patch } : c)));
  }

  function addTitle() {
    const t = titleDraft.trim();
    if (!t || titles.includes(t) || titles.length >= 12) return setTitleDraft('');
    setTitles((xs) => [...xs, t]);
    setTitleDraft('');
  }

  async function finish() {
    setErr('');
    setBusy(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...f, resumeText: resumeText || undefined, citizenship, workCountries, answers, titles, levels, remoteOnly }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? 'Could not save.');
        setBusy(false);
        return;
      }
      try { sessionStorage.removeItem('shortlist:resume-draft'); } catch { /* ignore */ }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setErr('Save failed. Check your connection and try again.');
      setBusy(false);
    }
  }

  const resumeState = parsing ? 'reading' : resumeText ? 'done' : 'waiting';
  const pct = [12, 40, 72, 100][step];

  return (
    <div className="ob">
      <div className="ob-card">
        <div className="ob-top">
          <span>Step {Math.max(1, step)} of 3</span>
          {step > 0 && (
            <button className="ob-back" type="button" onClick={() => setStep((s) => s - 1)}>
              ← Back
            </button>
          )}
        </div>
        <div className="ob-prog"><i style={{ width: `${pct}%` }} /></div>

        <div className="ob-body">
          <div className="ob-rail">
            <div className="ob-railrow">
              <span className="ob-raillabel">Resume</span>
              <span className={`ob-pill ob-pill-${resumeState}`}>
                {resumeState === 'done' ? 'done' : resumeState === 'reading' ? 'reading' : 'waiting'}
              </span>
            </div>
            <p className="ob-railp">
              {resumeState === 'done'
                ? `We read your resume and recognised ${skills.length || 'your'} skills. Only these can be claimed on your behalf.`
                : 'Upload your resume and we pull out your skills, roles and dates. Nothing is invented.'}
            </p>
            <h4 className="ob-railh">Why we ask</h4>
            <p className="ob-railp">
              Every application form asks these same questions. Answer them once here and
              they are filled in for you from then on.
            </p>
            {skills.length > 0 && (
              <>
                <h4 className="ob-railh">Recognised</h4>
                <div className="ob-chips">
                  {skills.slice(0, 14).map((s) => <span className="kw kw-y" key={s}>{s}</span>)}
                  {skills.length > 14 && <span className="kw">+{skills.length - 14}</span>}
                </div>
              </>
            )}
          </div>

          <div className="ob-main">
            {step === 0 && (
              <>
                <div className="ob-eyebrow">Resume</div>
                <h2 className="ob-h2">Upload your resume.</h2>
                <p className="ob-lede">
                  We pull out your experience and skills. You can check them before anything is sent.
                </p>

                {!resumeText && (
                  <div
                    className={`dropzone${dragging ? ' dragging' : ''}${err ? ' bad' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void takeFile(file);
                    }}
                    onClick={() => fileRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}
                  >
                    <div className="dz-icon">↑</div>
                    <div className="dz-title">{parsing ? 'Reading your resume…' : 'Drop your resume here, or browse'}</div>
                    <div className="dz-sub">PDF, Word .docx or plain text · up to 5 MB</div>
                  </div>
                )}

                {resumeText && (
                  <div className="ob-file">
                    <span className="ob-fileicon">✓</span>
                    <span className="ob-filemeta">
                      <b>{fileName || 'Your resume'}</b>
                      <span>{resumeText.length.toLocaleString()} characters · {skills.length} skills recognised</span>
                    </span>
                    <button
                      className="ob-x"
                      type="button"
                      onClick={() => { setResumeText(''); setSkills([]); setFileName(''); }}
                      aria-label="Remove resume"
                    >×</button>
                  </div>
                )}

                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,application/pdf"
                  hidden
                  onChange={(e) => { const file = e.target.files?.[0]; if (file) void takeFile(file); }}
                />

                <p className="ob-fine">
                  A scanned PDF has no text in it to read. If yours is a scan, export a text PDF
                  from Word or Google Docs first.
                </p>
              </>
            )}

            {step === 1 && (
              <>
                <div className="ob-eyebrow">Location</div>
                <h2 className="ob-h2">Where do you live?</h2>
                <p className="ob-lede">Most application forms want a full address. We fill it in from here.</p>

                <div className="fld">
                  <label className="ob-lab" htmlFor="ob-name">Full name</label>
                  <input id="ob-name" type="text" autoComplete="name" className="ob-in"
                    value={f.fullName} onChange={set('fullName')} placeholder="As it appears on your resume" />
                </div>

                <div className="fld">
                  <label className="ob-lab" htmlFor="ob-addr">Address</label>
                  <input id="ob-addr" type="text" autoComplete="street-address" className="ob-in"
                    value={f.addressLine} onChange={set('addressLine')} placeholder="Street and number" />
                </div>

                <div className="ob-two">
                  <div className="fld">
                    <label className="ob-lab" htmlFor="ob-city">City</label>
                    <input id="ob-city" type="text" autoComplete="address-level2" className="ob-in"
                      value={f.city} onChange={set('city')} placeholder="Hyderabad" />
                  </div>
                  <div className="fld">
                    <label className="ob-lab" htmlFor="ob-zip">Postcode / ZIP</label>
                    <input id="ob-zip" type="text" inputMode="numeric" autoComplete="postal-code" className="ob-in"
                      value={f.postalCode} onChange={set('postalCode')} placeholder="500001" />
                  </div>
                </div>

                <div className="ob-two">
                  <div className="fld">
                    <label className="ob-lab" htmlFor="ob-country">Country</label>
                    <select id="ob-country" autoComplete="country-name" className="ob-in"
                      value={f.country} onChange={set('country')}>
                      <option value="">Select a country…</option>
                      {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="fld">
                    <label className="ob-lab" htmlFor="ob-state">State / region</label>
                    <input id="ob-state" type="text" autoComplete="address-level1" className="ob-in"
                      value={f.state} onChange={set('state')} placeholder="Telangana" />
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="ob-eyebrow">Work eligibility</div>
                <h2 className="ob-h2">Where can you work?</h2>
                <p className="ob-lede">
                  Add each country you would take a job in, then answer two questions for each.
                  Being authorised in one country says nothing about another, so every form asks per country.
                </p>

                <div className="fld">
                  <label className="ob-lab" htmlFor="ob-cit">Countries of citizenship</label>
                  <div className="ob-tags">
                  {citizenship.map((c) => (
                    <span className="ob-tag" key={c}>
                      {c}
                      <button type="button" onClick={() => setCitizenship((xs) => xs.filter((x) => x !== c))} aria-label={`Remove ${c}`}>×</button>
                    </span>
                    ))}
                  </div>
                  <select
                    id="ob-cit"
                    className="ob-in"
                    value=""
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v && !citizenship.includes(v)) setCitizenship((xs) => [...xs, v]);
                    }}
                  >
                    <option value="">Add a citizenship…</option>
                    {COUNTRIES.filter((c) => !citizenship.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div className="fld">
                  <label className="ob-lab" htmlFor="ob-work">Countries where you want to work <span className="req">required</span></label>
                  <select id="ob-work" className="ob-in" value="" onChange={(e) => addWorkCountry(e.target.value)}>
                    <option value="">Search and add a country…</option>
                    {COUNTRIES.filter((c) => !workCountries.some((w) => w.country === c)).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {workCountries.map((wc) => (
                  <div className="ob-country" key={wc.country}>
                    <div className="ob-countryh">
                      <b>{wc.country}</b>
                      <button type="button" onClick={() => setWorkCountries((cs) => cs.filter((c) => c.country !== wc.country))}>
                        × Remove
                      </button>
                    </div>

                    <div className="ob-q">Are you legally authorised to work in {wc.country}?</div>
                    <div className="ob-yn">
                      <button type="button" className={wc.authorized === true ? 'on' : ''} onClick={() => patchCountry(wc.country, { authorized: true })}>Yes</button>
                      <button type="button" className={wc.authorized === false ? 'on' : ''} onClick={() => patchCountry(wc.country, { authorized: false })}>No</button>
                    </div>

                    <div className="ob-q">Will you now or in future need sponsorship in {wc.country}?</div>
                    <div className="ob-yn">
                      <button type="button" className={wc.needsSponsorship === true ? 'on' : ''} onClick={() => patchCountry(wc.country, { needsSponsorship: true })}>Yes</button>
                      <button type="button" className={wc.needsSponsorship === false ? 'on' : ''} onClick={() => patchCountry(wc.country, { needsSponsorship: false })}>No</button>
                    </div>

                    <div className="ob-q">Authorisation basis</div>
                    <select className="ob-in" aria-label={`Authorisation basis in ${wc.country}`}
                      value={wc.basis} onChange={(e) => patchCountry(wc.country, { basis: e.target.value })}>
                      <option value="">Select a status…</option>
                      {AUTH_BASIS.map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                ))}

                <div className="ob-two" style={{ marginTop: 6 }}>
                  <div className="fld">
                    <label className="ob-lab" htmlFor="ob-phone">Phone</label>
                    <input id="ob-phone" type="tel" inputMode="tel" autoComplete="tel" className="ob-in"
                      value={f.phone} onChange={set('phone')} placeholder="+91 98765 43210" />
                  </div>
                  <div className="fld">
                    <label className="ob-lab" htmlFor="ob-sal">Expected salary <span className="opt">optional</span></label>
                    <input id="ob-sal" type="text" className="ob-in"
                      value={f.expectedSalary} onChange={set('expectedSalary')} placeholder="₹12,00,000" />
                  </div>
                </div>

                <button className="ob-more" type="button" onClick={() => setShowMore((v) => !v)}>
                  {showMore ? '▾' : '▸'} Work preferences
                </button>
                {showMore && (
                  <div className="ob-prefs">
                    {PREF_QUESTIONS.map((p) => (
                      <div className="ob-prefrow" key={p.id}>
                        <div>
                          <b>{p.q}</b>
                          {p.hint && <span>{p.hint}</span>}
                        </div>
                        <div className="ob-yn">
                          {p.opts.map((o) => (
                            <button
                              key={o}
                              type="button"
                              className={answers[p.id] === o ? 'on' : ''}
                              onClick={() => setAnswers((a) => ({ ...a, [p.id]: o }))}
                            >{o}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="ob-fine">
                  Shortlist never answers a veteran, gender, race or disability question for you.
                  Those are left blank for you to fill in yourself if you choose to.
                </p>
              </>
            )}

            {step === 3 && (
              <>
                <div className="ob-eyebrow">Your job feed</div>
                <h2 className="ob-h2">What are you looking for?</h2>
                <p className="ob-lede">
                  Job titles to search for. Add the exact words you would type into a job board —
                  matching runs on the posting&apos;s own wording.
                </p>

                <div className="fld">
                  <label className="ob-lab" htmlFor="ob-title">Job titles</label>
                  {titles.length > 0 && (
                    <div className="ob-tags">
                      {titles.map((t) => (
                        <span className="ob-tag" key={t}>
                          {t}
                          <button type="button" onClick={() => setTitles((xs) => xs.filter((x) => x !== t))} aria-label={`Remove ${t}`}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="ob-add">
                    <input
                      id="ob-title"
                      type="text"
                      className="ob-in"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTitle(); } }}
                      placeholder="QA Automation Engineer"
                    />
                    <button className="btn-ctl" type="button" onClick={addTitle} disabled={!titleDraft.trim()}>Add</button>
                  </div>
                  {titles.length === 0 && <p className="ob-none">No titles yet — add at least one to finish.</p>}
                </div>

                <label className="ob-lab">Level</label>
                <div className="ob-levels">
                  {LEVELS.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      className={levels.includes(l.id) ? 'on' : ''}
                      onClick={() => setLevels((xs) => xs.includes(l.id) ? xs.filter((x) => x !== l.id) : [...xs, l.id])}
                    >{l.label}</button>
                  ))}
                </div>

                <label className="ob-check">
                  <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} />
                  Remote roles only
                </label>

                <p className="ob-fine">
                  Jobs posted in the last 7 days. You can change all of this later from your feed.
                </p>
              </>
            )}

            {err && <div className="msg err" style={{ marginTop: 14 }}>{err}</div>}

            <div className="ob-foot">
              {step < 3 ? (
                <button
                  className="btn-pill solid"
                  type="button"
                  disabled={parsing || (step === 2 && workCountries.length === 0)}
                  onClick={() => setStep((s) => s + 1)}
                >
                  Continue ›
                </button>
              ) : (
                <button className="btn-pill solid" type="button" disabled={busy || titles.length === 0} onClick={finish}>
                  {busy ? 'Saving…' : 'Finish ›'}
                </button>
              )}
              {step === 0 && !resumeText && (
                <button className="ob-skip" type="button" onClick={() => setStep(1)}>Skip for now</button>
              )}
              {step === 2 && workCountries.length === 0 && (
                <span className="ob-need">Add at least one country you would work in.</span>
              )}
              {step === 3 && titles.length === 0 && (
                <span className="ob-need">Add at least one job title.</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
