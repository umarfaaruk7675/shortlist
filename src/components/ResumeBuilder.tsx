'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Award, BookOpen, Briefcase, Download, FolderGit2, Languages, Plus, Sparkles, Trash2, User, Wrench } from 'lucide-react';
import { PROFILE_KINDS, profileKind, resumeToText, type Education, type Experience, type Project, type ResumeData } from '@/lib/resume/schema';
import { EASE } from '@/components/motion';

const emptyExp = (): Experience => ({ role: '', company: '', location: '', start: '', end: '', bullets: [''] });
const emptyEdu = (): Education => ({ degree: '', school: '', location: '', start: '', end: '', score: '' });
const emptyProj = (): Project => ({ name: '', link: '', tech: '', bullets: [''] });

function Section({ icon: Icon, title, hint, children }: { icon: typeof User; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <motion.section className="card rb-sec" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }}>
      <div className="card-head">
        <h2><Icon size={16} style={{ display: 'inline', verticalAlign: -2, marginRight: 8, color: 'var(--accent)' }} />{title}</h2>
      </div>
      <div className="card-body">
        {hint && <p className="fine" style={{ marginTop: -6, marginBottom: 14 }}>{hint}</p>}
        {children}
      </div>
    </motion.section>
  );
}

function Field({ label, value, onChange, placeholder, type = 'text', opt }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; opt?: boolean;
}) {
  return (
    <div className="field">
      <label className="label">{label}{opt && <span className="opt">optional</span>}</label>
      <input className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Lines({ label, value, onChange, placeholder, rows = 4, hint }: {
  label: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; rows?: number; hint?: string;
}) {
  return (
    <div className="field">
      <label className="label">{label}</label>
      <textarea className="input rb-lines" rows={rows} value={value.join('\n')} placeholder={placeholder} onChange={(e) => onChange(e.target.value.split('\n'))} />
      {hint && <span className="fine">{hint}</span>}
    </div>
  );
}

function Entry({ title, onRemove, children }: { title: string; onRemove: () => void; children: React.ReactNode }) {
  return (
    <motion.div className="rb-entry" layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} style={{ overflow: 'hidden' }}>
      <div className="rb-entry-head">
        <b>{title}</b>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onRemove}><Trash2 /> Remove</button>
      </div>
      {children}
    </motion.div>
  );
}

export function ResumeBuilder({ initial, userKey, next }: { initial: ResumeData; userKey: string; next: string }) {
  const router = useRouter();
  const storeKey = `shortlist:resume-builder:${userKey}`;
  const [d, setD] = useState<ResumeData>(initial);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const urlRef = useRef<string | null>(null);

  // The draft remembers which resume it started from, so a newly uploaded
  // resume (or one saved from another device) is never hidden by an old draft.
  const base = useMemo(() => resumeToText(initial), [initial]);

  // Pick up an unsaved draft from this browser.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      // Restored after mount on purpose: localStorage does not exist on the server.
      const draft = raw ? (JSON.parse(raw) as { base?: string; data?: Partial<ResumeData> }) : null;
      if (draft?.data && draft.base === base) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setD((cur) => ({ ...cur, ...draft.data }));
      } else if (raw) {
        localStorage.removeItem(storeKey);
      }
    } catch { /* storage unavailable */ }
  }, [storeKey, base]);

  const set = <K extends keyof ResumeData>(k: K, v: ResumeData[K]) => setD((s) => ({ ...s, [k]: v }));
  const patch = <K extends 'experience' | 'education' | 'projects' | 'certifications' | 'publications' | 'skills'>(k: K, i: number, v: Partial<ResumeData[K][number]>) =>
    setD((s) => ({ ...s, [k]: (s[k] as unknown[]).map((x, j) => (j === i ? { ...(x as object), ...v } : x)) }));
  const remove = (k: 'experience' | 'education' | 'projects' | 'certifications' | 'publications' | 'skills', i: number) =>
    setD((s) => ({ ...s, [k]: (s[k] as unknown[]).filter((_, j) => j !== i) }));

  // Live preview: render the real PDF in the browser, debounced.
  const render = useCallback(async (data: ResumeData) => {
    if (!data.fullName.trim()) return;
    setRendering(true);
    try {
      const { renderResumePdf } = await import('@/lib/resume/pdf');
      const bytes = await renderResumePdf(data);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = url;
      setPdfUrl(url);
    } catch (e) {
      console.error('preview failed', e);
    } finally {
      setRendering(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void render(d);
      try { localStorage.setItem(storeKey, JSON.stringify({ base, data: d })); } catch { /* ignore */ }
    }, 450);
    return () => clearTimeout(t);
  }, [d, render, storeKey, base]);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  function download() {
    if (!pdfUrl) return;
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = `${(d.fullName || 'Resume').replace(/[^\p{L}\p{N} ]/gu, '').trim().replace(/\s+/g, '_')}_Resume.pdf`;
    a.click();
  }

  async function save() {
    setErr('');
    if (!d.fullName.trim() || !d.email.trim()) { setErr('Add your name and email first.'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/resume/build', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(json.error ?? 'Could not save.'); setBusy(false); return; }
      try { localStorage.removeItem(storeKey); } catch { /* ignore */ }
      router.push(next);
      router.refresh();
    } catch {
      setErr('Save failed. Check your connection.');
      setBusy(false);
    }
  }

  return (
    <div className="rb">
      <div className="rb-head">
        <div>
          <div className="kicker">Resume builder</div>
          <h1>Build your resume in a few minutes.</h1>
          <p className="lede">Answer each section in your own words. The preview updates as you type, and you can download it as a PDF any time.</p>
        </div>
      </div>

      <div className="rb-grid">
        <div className="rb-form">
          <Section icon={User} title="Contact">
            <div className="row-2">
              <Field label="Full name" value={d.fullName} onChange={(v) => set('fullName', v)} placeholder="Ravi Kumar" />
              <Field label="Headline" value={d.headline} onChange={(v) => set('headline', v)} placeholder="QA Automation Engineer" opt />
            </div>
            <div className="row-2">
              <Field label="Email" type="email" value={d.email} onChange={(v) => set('email', v)} placeholder="you@example.com" />
              <Field label="Phone" type="tel" value={d.phone} onChange={(v) => set('phone', v)} placeholder="+91 98765 43210" />
            </div>
            <Field label="Location" value={d.location} onChange={(v) => set('location', v)} placeholder="Hyderabad, India" />
            <div className="row-2">
              <Field label="LinkedIn" value={d.linkedin} onChange={(v) => set('linkedin', v)} placeholder="linkedin.com/in/your-name" opt />
              <Field label="GitHub" value={d.github ?? ''} onChange={(v) => set('github', v)} placeholder="github.com/your-name" opt />
              <Field label="Portfolio or website" value={d.website} onChange={(v) => set('website', v)} placeholder="your-name.vercel.app" opt />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <span className="label">More profiles <span className="opt">LeetCode, Kaggle, HackerRank and more</span></span>
              <p className="hint" style={{ marginTop: 0 }}>On the resume each one shows as its name, like LinkedIn or GitHub, and opens the link when clicked.</p>
              <AnimatePresence initial={false}>
                {(d.profiles ?? []).map((x, i) => (
                  <motion.div key={i} className="rb-profile" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <select className="input" value={x.kind || 'Other'} aria-label="Platform"
                      onChange={(e) => set('profiles', d.profiles.map((p, j) => (j === i ? { ...p, kind: e.target.value } : p)))}>
                      {PROFILE_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                    <input className="input" value={x.url} placeholder="leetcode.com/u/your-name" inputMode="url" aria-label="Profile link"
                      onChange={(e) => {
                        const url = e.target.value;
                        const guess = profileKind(url);
                        set('profiles', d.profiles.map((p, j) => (j === i ? { url, kind: guess && (!p.kind || p.kind === 'Other') ? guess : p.kind } : p)));
                      }} />
                    <button type="button" className="btn btn-quiet btn-sm" aria-label="Remove profile"
                      onClick={() => set('profiles', d.profiles.filter((_, j) => j !== i))}><Trash2 /></button>
                  </motion.div>
                ))}
              </AnimatePresence>
              {(d.profiles ?? []).length < 8 && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('profiles', [...(d.profiles ?? []), { kind: 'LeetCode', url: '' }])}><Plus /> Add profile</button>
              )}
            </div>
          </Section>

          <Section icon={Sparkles} title="Summary" hint="Two or three lines: what you do, for how long, and what you are good at.">
            <div className="field" style={{ marginBottom: 0 }}>
              <textarea className="input rb-lines" rows={3} value={d.summary} onChange={(e) => set('summary', e.target.value)}
                placeholder="QA engineer with two years of experience building Selenium regression suites and running them in CI/CD." />
            </div>
          </Section>

          <Section icon={Briefcase} title="Experience" hint="Internships count. Start each point with a verb and add a number where you can.">
            <AnimatePresence initial={false}>
              {d.experience.map((e, i) => (
                <Entry key={i} title={e.role || `Role ${i + 1}`} onRemove={() => remove('experience', i)}>
                  <div className="row-2">
                    <Field label="Job title" value={e.role} onChange={(v) => patch('experience', i, { role: v })} placeholder="QA Intern" />
                    <Field label="Company" value={e.company} onChange={(v) => patch('experience', i, { company: v })} placeholder="Acme Pvt Ltd" />
                  </div>
                  <div className="rb-three">
                    <Field label="Start" value={e.start} onChange={(v) => patch('experience', i, { start: v })} placeholder="Jan 2024" />
                    <Field label="End" value={e.end} onChange={(v) => patch('experience', i, { end: v })} placeholder="Present" />
                    <Field label="Location" value={e.location} onChange={(v) => patch('experience', i, { location: v })} placeholder="Hyderabad" opt />
                  </div>
                  <Lines label="What you did, one point per line" value={e.bullets} onChange={(v) => patch('experience', i, { bullets: v })}
                    placeholder={'Automated 120 regression tests with Selenium and Java\nCut release testing time from 3 days to 1'} />
                </Entry>
              ))}
            </AnimatePresence>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('experience', [...d.experience, emptyExp()])}><Plus /> Add experience</button>
          </Section>

          <Section icon={FolderGit2} title="Projects" hint="Freshers: projects carry the most weight. Say what you built, with what, and the result.">
            <AnimatePresence initial={false}>
              {d.projects.map((p, i) => (
                <Entry key={i} title={p.name || `Project ${i + 1}`} onRemove={() => remove('projects', i)}>
                  <div className="row-2">
                    <Field label="Project name" value={p.name} onChange={(v) => patch('projects', i, { name: v })} placeholder="Fire and smoke detection" />
                    <Field label="Link" value={p.link} onChange={(v) => patch('projects', i, { link: v })} placeholder="github.com/you/project" opt />
                  </div>
                  <Field label="Tech used" value={p.tech} onChange={(v) => patch('projects', i, { tech: v })} placeholder="Python, YOLOv11, OpenCV" />
                  <Lines label="Highlights, one per line" value={p.bullets} onChange={(v) => patch('projects', i, { bullets: v })} rows={3}
                    placeholder="Trained a detector reaching 93% mAP on 6,000 images" />
                </Entry>
              ))}
            </AnimatePresence>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('projects', [...d.projects, emptyProj()])}><Plus /> Add project</button>
          </Section>

          <Section icon={BookOpen} title="Education">
            <AnimatePresence initial={false}>
              {d.education.map((e, i) => (
                <Entry key={i} title={e.degree || `Education ${i + 1}`} onRemove={() => remove('education', i)}>
                  <div className="row-2">
                    <Field label="Degree" value={e.degree} onChange={(v) => patch('education', i, { degree: v })} placeholder="B.Tech, Computer Science" />
                    <Field label="College or school" value={e.school} onChange={(v) => patch('education', i, { school: v })} placeholder="JNTU Hyderabad" />
                  </div>
                  <div className="rb-four">
                    <Field label="Start" value={e.start} onChange={(v) => patch('education', i, { start: v })} placeholder="2021" />
                    <Field label="End" value={e.end} onChange={(v) => patch('education', i, { end: v })} placeholder="2025" />
                    <Field label="CGPA or %" value={e.score} onChange={(v) => patch('education', i, { score: v })} placeholder="CGPA 7.8" opt />
                    <Field label="Location" value={e.location} onChange={(v) => patch('education', i, { location: v })} placeholder="Hyderabad" opt />
                  </div>
                </Entry>
              ))}
            </AnimatePresence>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('education', [...d.education, emptyEdu()])}><Plus /> Add education</button>
          </Section>

          <Section icon={Wrench} title="Skills" hint="Use the exact names employers use: Python, React, SQL. Separate with commas.">
            <AnimatePresence initial={false}>
              {d.skills.map((s, i) => (
                <motion.div key={i} className="rb-skill" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <input className="input" value={s.label} placeholder="Group" onChange={(e) => patch('skills', i, { label: e.target.value })} aria-label="Skill group" />
                  <input className="input" value={s.items} placeholder="Python, SQL, Git" onChange={(e) => patch('skills', i, { items: e.target.value })} aria-label="Skills" />
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => remove('skills', i)} aria-label="Remove group"><Trash2 /></button>
                </motion.div>
              ))}
            </AnimatePresence>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('skills', [...d.skills, { label: '', items: '' }])}><Plus /> Add skill group</button>
          </Section>

          <Section icon={BookOpen} title="Publications">
            <AnimatePresence initial={false}>
              {(d.publications ?? []).map((x, i) => (
                <motion.div key={i} className="rb-cert" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <input className="input" value={x.title} placeholder="Paper or article title" onChange={(e) => patch('publications', i, { title: e.target.value })} aria-label="Publication title" />
                  <input className="input" value={x.venue} placeholder="Journal, conference or book" onChange={(e) => patch('publications', i, { venue: e.target.value })} aria-label="Published in" />
                  <input className="input" value={x.year} placeholder="Year" onChange={(e) => patch('publications', i, { year: e.target.value })} aria-label="Year" />
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => remove('publications', i)} aria-label="Remove publication"><Trash2 /></button>
                  <input className="input rb-link" value={x.link} placeholder="Link, DOI or paper URL (optional)" onChange={(e) => patch('publications', i, { link: e.target.value })} aria-label="Publication link" inputMode="url" />
                </motion.div>
              ))}
            </AnimatePresence>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('publications', [...(d.publications ?? []), { title: '', venue: '', year: '', link: '' }])}><Plus /> Add publication</button>
          </Section>

          <Section icon={Award} title="Certifications and achievements">
            <AnimatePresence initial={false}>
              {d.certifications.map((c, i) => (
                <motion.div key={i} className="rb-cert" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <input className="input" value={c.name} placeholder="Certificate" onChange={(e) => patch('certifications', i, { name: e.target.value })} aria-label="Certificate" />
                  <input className="input" value={c.issuer} placeholder="Issuer" onChange={(e) => patch('certifications', i, { issuer: e.target.value })} aria-label="Issuer" />
                  <input className="input" value={c.year} placeholder="Year" onChange={(e) => patch('certifications', i, { year: e.target.value })} aria-label="Year" />
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => remove('certifications', i)} aria-label="Remove certificate"><Trash2 /></button>
                  <input className="input rb-link" value={c.link ?? ''} placeholder="Credential link (optional)" onChange={(e) => patch('certifications', i, { link: e.target.value })} aria-label="Credential link" inputMode="url" />
                </motion.div>
              ))}
            </AnimatePresence>
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginBottom: 18 }} onClick={() => set('certifications', [...d.certifications, { name: '', issuer: '', year: '', link: '' }])}><Plus /> Add certification</button>
            <Lines label="Achievements, one per line" value={d.achievements.length ? d.achievements : ['']} onChange={(v) => set('achievements', v)} rows={3}
              placeholder="Winner, college hackathon 2024" />
          </Section>

          <Section icon={Languages} title="Languages">
            <Field label="Languages you speak" value={d.languages} onChange={(v) => set('languages', v)} placeholder="English, Telugu, Hindi" opt />
          </Section>
        </div>

        <aside className="rb-side">
          <div className="rb-preview card">
            <div className="rb-preview-bar">
              <div className="seg" role="group" aria-label="Style">
                {(['classic', 'modern'] as const).map((s) => (
                  <button key={s} type="button" className={d.style === s ? 'on' : ''} aria-pressed={d.style === s} onClick={() => set('style', s)}>
                    {s === 'classic' ? 'Classic' : 'Modern'}
                  </button>
                ))}
              </div>
              {rendering && <span className="spin" aria-label="Updating preview" />}
            </div>
            {pdfUrl ? (
              <iframe className="rb-frame" src={`${pdfUrl}#toolbar=0&navpanes=0&view=FitH`} title="Resume preview" />
            ) : (
              <div className="rb-empty"><span>Add your name to see the preview.</span></div>
            )}
          </div>

          <AnimatePresence>
            {err && (
              <motion.div className="msg msg-err" role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{err}</motion.div>
            )}
          </AnimatePresence>

          <div className="rb-actions">
            <button type="button" className="btn btn-ghost" onClick={download} disabled={!pdfUrl}><Download /> Download PDF</button>
            <button type="button" className="btn btn-accent" onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save and use this resume'} {!busy && <ArrowRight className="arrow" />}
            </button>
          </div>
          <p className="fine">One column, standard headings, no tables or images, so applicant tracking systems read every line. Your draft is kept in this browser until you save.</p>
        </aside>
      </div>
    </div>
  );
}
