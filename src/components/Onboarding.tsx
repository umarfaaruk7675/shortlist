'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { storeOriginal } from '@/lib/resume/store-original';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChevronRight, FileCheck2, PenLine, Upload, X } from 'lucide-react';
import { STASH_KEY } from '@/components/HeroUpload';
import { Category } from '@/components/Category';
import { AddressFields, ContactFields, PreferenceFields, TagList, WorkFields, type Contact, type WorkCountry } from '@/components/ProfileFields';
import { FormDetailsFields } from '@/components/FormDetailsFields';
import { detailsFromResume, fillGaps, formDetailsSchema, type FormDetails } from '@/lib/form-details';
import { EASE } from '@/components/motion';

export interface OnboardingSeed extends Contact {
  citizenship: string[];
  workCountries: WorkCountry[];
  answers: Record<string, string>;
  titles: string[];
  levels: string[];
  remoteOnly: boolean;
  hasResume: boolean;
  details: FormDetails;
  /** What the saved resume already answers. */
  fromResume: Partial<FormDetails>;
  startStep: number;
}

const STEPS = ['Resume', 'About you', 'Work eligibility', 'Form details', 'Job feed'];

/** Experience, asked plainly. Each answer maps to the levels the feed shows. */
const EXPERIENCE = [
  { id: 'student', label: 'Student', hint: 'Still studying', levels: ['internship', 'entry'] },
  { id: 'fresher', label: 'Fresher', hint: 'Under 1 year', levels: ['internship', 'entry'] },
  { id: 'early', label: '1 to 3 years', hint: 'Early career', levels: ['entry', 'mid'] },
  { id: 'mid', label: '3 to 5 years', hint: 'Mid level', levels: ['mid', 'experienced'] },
  { id: 'senior', label: '5+ years', hint: 'Senior', levels: ['experienced'] },
] as const;

function experienceOf(levels: string[]): string {
  const key = [...levels].sort().join(',');
  const hit = EXPERIENCE.find((e) => [...e.levels].sort().join(',') === key);
  return hit?.id ?? '';
}

export function Onboarding({ seed }: { seed: OnboardingSeed }) {
  const router = useRouter();
  const [step, setStep] = useState(seed.startStep);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // resume
  const [resumeText, setResumeText] = useState('');
  const [fileName, setFileName] = useState('');
  const [origFile, setOrigFile] = useState<File | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // the rest
  const [f, setF] = useState<Contact>({
    fullName: seed.fullName,
    phone: seed.phone,
    addressLine: seed.addressLine,
    city: seed.city,
    state: seed.state,
    postalCode: seed.postalCode,
    country: seed.country,
    expectedSalary: seed.expectedSalary,
    linkedinUrl: seed.linkedinUrl,
  });
  const [citizenship, setCitizenship] = useState<string[]>(seed.citizenship);
  const [workCountries, setWorkCountries] = useState<WorkCountry[]>(seed.workCountries);
  const [details, setDetails] = useState<FormDetails>(() => fillGaps(seed.details, seed.fromResume));
  const [answers, setAnswers] = useState<Record<string, string>>(seed.answers);
  const [titles, setTitles] = useState<string[]>(seed.titles);
  const [titleDraft, setTitleDraft] = useState('');
  const [levels, setLevels] = useState<string[]>(seed.levels);
  const [experience, setExperience] = useState<string>(() => experienceOf(seed.levels));
  const [remoteOnly, setRemoteOnly] = useState(seed.remoteOnly);
  const [showMore, setShowMore] = useState(false);
  const [dir, setDir] = useState(1);

  const go = (to: number) => {
    setErr('');
    // Leaving the details step: point at a bad value here, not after Finish.
    if (step === 3 && to > step) {
      const ok = formDetailsSchema.safeParse(details);
      if (!ok.success) {
        const issue = ok.error.issues[0];
        setErr(issue?.message ?? 'Check the details above.');
        // Open the category it is in, so the field can be seen.
        const el = document.getElementById(`fd-${String(issue?.path[0])}`);
        el?.closest('details')?.setAttribute('open', '');
        el?.focus();
        return;
      }
    }
    // A resume read just now answers some of the details.
    if (to === 3 && resumeText) {
      try { setDetails((d) => fillGaps(d, detailsFromResume(resumeText))); } catch { /* the user can type them */ }
    }
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  // A resume stashed by the landing-page drop zone follows the user in.
  useEffect(() => {
    try {
      const stash = sessionStorage.getItem(STASH_KEY);
      if (stash && stash.length >= 120) {
        // Restored after mount on purpose: sessionStorage does not exist on the server.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setResumeText(stash);
        setFileName('from the home page');
      }
    } catch { /* private mode */ }
  }, []);

  const patchContact = (patch: Partial<Contact>) => setF((s) => ({ ...s, ...patch }));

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
        setOrigFile(file);
      }
    } catch {
      setErr('Upload failed. Check your connection and try again.');
      setFileName('');
    } finally {
      setParsing(false);
    }
  }, []);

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
        body: JSON.stringify({ ...f, resumeText: resumeText || undefined, citizenship, workCountries, answers, details, titles, levels, remoteOnly }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? 'Could not save.');
        setBusy(false);
        return;
      }
      if (origFile && resumeText) await storeOriginal(origFile);
      try { sessionStorage.removeItem(STASH_KEY); } catch { /* ignore */ }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setErr('Save failed. Check your connection and try again.');
      setBusy(false);
    }
  }

  const have = (vals: string[]) => {
    const n = vals.filter((v) => v.trim()).length;
    return { note: n === vals.length ? 'Done' : `${n} of ${vals.length}`, done: n === vals.length };
  };

  return (
    <div className="ob">
      <div className="ob-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((label, k) => (
          <div key={label} className={`ob-step${k === step ? ' on' : ''}${k < step ? ' done' : ''}`}>
            <i>
              <motion.b initial={false} animate={{ scaleX: k <= step ? 1 : 0 }} transition={{ duration: 0.5, ease: EASE }} />
            </i>
            {label}
          </div>
        ))}
      </div>

      <div className="ob-main">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div
              key={step}
              custom={dir}
              initial={{ opacity: 0, x: dir * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -28 }}
              transition={{ duration: 0.32, ease: EASE }}
            >
              {step === 0 && (
                <>
                  <h2>Upload your resume</h2>
                  <p className="lede">We pull out your experience and skills. You can check them before anything is sent.</p>

                  {!resumeText ? (
                    <div
                      className={`drop${dragging ? ' dragging' : ''}${err ? ' bad' : ''}`}
                      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) void takeFile(file);
                      }}
                      onClick={() => { if (!parsing) fileRef.current?.click(); }}
                      role="button"
                      tabIndex={0}
                      aria-busy={parsing}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
                    >
                      <span className="drop-icon" aria-hidden="true">{parsing ? <span className="spin" /> : <Upload />}</span>
                      <p className="drop-title">{parsing ? 'Reading your resume…' : <>Drop your resume here, or <u>browse</u></>}</p>
                      <p className="drop-sub">PDF, Word .docx or plain text, up to 5 MB</p>
                    </div>
                  ) : (
                    <motion.div className="ob-file" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
                      <span className="ob-file-icon"><FileCheck2 /></span>
                      <div>
                        <b>{fileName || 'Your resume'}</b>
                        <span>{resumeText.length.toLocaleString()} characters{skills.length ? ` · ${skills.length} skills recognised` : ''}</span>
                      </div>
                      <button type="button" onClick={() => { setResumeText(''); setSkills([]); setFileName(''); setOrigFile(null); }} aria-label="Remove resume"><X /></button>
                    </motion.div>
                  )}

                  {skills.length > 0 && (
                    <div className="chips" aria-label="Recognised skills">
                      {skills.slice(0, 14).map((k) => <span className="kw" key={k}>{k}</span>)}
                      {skills.length > 14 && <span className="kw">+{skills.length - 14}</span>}
                    </div>
                  )}

                  {!resumeText && (
                    <div className="build-cta">
                      <div>
                        <b>{seed.hasResume ? 'Your resume is saved.' : 'No resume yet?'}</b>
                        <span>
                          {seed.hasResume
                            ? 'Continue with it, upload a new file above, or edit it in the builder.'
                            : 'Answer a few questions and we build a clean, ATS-friendly resume you can also download.'}
                        </span>
                      </div>
                      <Link className="btn btn-primary btn-sm" href="/onboarding/resume?next=/onboarding">
                        <PenLine /> {seed.hasResume ? 'Open builder' : 'Build my resume'}
                      </Link>
                    </div>
                  )}

                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,application/pdf"
                    hidden
                    onChange={(e) => { const file = e.target.files?.[0]; if (file) void takeFile(file); e.target.value = ''; }}
                  />

                  <p className="fine" style={{ marginTop: 14 }}>
                    A scanned PDF has no text in it to read. If yours is a scan, export a text PDF from Word or Google Docs first.
                  </p>
                </>
              )}

              {step === 1 && (
                <>
                  <h2>About you</h2>
                  <p className="lede">Forms ask these every time. Answer once and we fill them in.</p>

                  <div className="cats">
                  <Category group="about" title="Name and contact" defaultOpen {...have([f.fullName, f.phone])}>
                    <ContactFields f={f} onChange={patchContact} />
                  </Category>

                  <Category group="about" title="Address" {...have([f.addressLine, f.city, f.state, f.postalCode, f.country])}>
                    <AddressFields f={f} onChange={patchContact} />
                  </Category>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <h2>Where can you work?</h2>
                  <p className="lede">Add each country you would take a job in. Remote roles open to those countries are included.</p>

                  <WorkFields citizenship={citizenship} setCitizenship={setCitizenship} workCountries={workCountries} setWorkCountries={setWorkCountries} />

                  <button className={`ob-more${showMore ? ' open' : ''}`} type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)}>
                    <ChevronRight /> Work preferences <span className="opt muted" style={{ fontWeight: 500 }}>optional</span>
                  </button>
                  <AnimatePresence initial={false}>
                    {showMore && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3, ease: EASE }}
                        style={{ overflow: 'hidden' }}
                      >
                        <PreferenceFields answers={answers} onChange={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <p className="fine" style={{ marginTop: 14 }}>
                    Shortliz never answers a veteran, gender, race or disability question for you.
                  </p>
                </>
              )}

              {step === 3 && (
                <>
                  <h2>Details forms ask for</h2>
                  <p className="lede">Open a category and fill in what you can. We added what your resume says.</p>
                  <FormDetailsFields value={details} onChange={(p) => { setErr(''); setDetails((d) => ({ ...d, ...p })); }} />
                </>
              )}

              {step === 4 && (
                <>
                  <h2>What are you looking for?</h2>
                  <p className="lede">Add the kinds of roles you want. Jobs that fit your resume show up even when the title is worded differently.</p>

                  <div className="field">
                    <label className="label" htmlFor="ob-title">Job titles <span className="req">required</span></label>
                    <TagList items={titles} remove={(t) => setTitles((xs) => xs.filter((x) => x !== t))} />
                    <div className="inline-add">
                      <input
                        id="ob-title" type="text" className="input" value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTitle(); } }}
                        placeholder="QA Automation Engineer"
                      />
                      <button className="btn btn-ghost" type="button" onClick={addTitle} disabled={!titleDraft.trim()}>Add</button>
                    </div>
                  </div>

                  <div className="field">
                    <span className="label">Your experience <span className="req">required</span></span>
                    <div className="exp-grid" role="radiogroup" aria-label="Your experience">
                      {EXPERIENCE.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          role="radio"
                          aria-checked={experience === e.id}
                          className={`exp-opt${experience === e.id ? ' on' : ''}`}
                          onClick={() => { setExperience(e.id); setLevels([...e.levels]); }}
                        >
                          <b>{e.label}</b>
                          <span>{e.hint}</span>
                        </button>
                      ))}
                    </div>
                    <span className="hint">We only show roles that fit. Students and freshers will not see jobs asking for years of experience.</span>
                  </div>

                  <label className="check">
                    <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} />
                    Remote roles only
                  </label>

                  <p className="fine">Your feed shows jobs posted in the last 7 days. You can change all of this later.</p>
                </>
              )}
            </motion.div>
          </AnimatePresence>

          <AnimatePresence>
            {err && (
              <motion.div className="msg msg-err" role="alert" style={{ marginTop: 14 }} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {err}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="ob-foot">
            {step > 0 && (
              <button className="btn btn-quiet" type="button" onClick={() => go(step - 1)}>
                <ArrowLeft /> Back
              </button>
            )}
            {step === 0 && !resumeText && !seed.hasResume && (
              <button className="btn btn-quiet" type="button" onClick={() => go(1)}>Skip for now</button>
            )}
            {step === 0 && !resumeText && seed.hasResume && <span className="need">Your saved resume is kept unless you upload a new one.</span>}
            {step === 2 && workCountries.length === 0 && <span className="need">Add at least one country you would work in.</span>}
            {step === 4 && titles.length === 0 && <span className="need">Add at least one job title.</span>}
            {step === 4 && titles.length > 0 && !experience && <span className="need">Pick your experience.</span>}
            <span className="spacer" />
            {step < 4 ? (
              <button
                className="btn btn-primary"
                type="button"
                disabled={parsing || (step === 0 && !resumeText && !seed.hasResume) || (step === 2 && workCountries.length === 0)}
                onClick={() => go(step + 1)}
              >
                Continue <ArrowRight />
              </button>
            ) : (
              <button className="btn btn-accent" type="button" disabled={busy || titles.length === 0 || !experience} onClick={finish}>
                {busy ? 'Finding your matches…' : 'Finish setup'} {!busy && <ArrowRight />}
              </button>
            )}
          </div>
      </div>
    </div>
  );
}
