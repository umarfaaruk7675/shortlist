'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CircleCheck, MailCheck } from 'lucide-react';

type Form = {
  companyName: string; companyWebsite: string; title: string; location: string; workMode: 'onsite' | 'hybrid' | 'remote';
  minYears: string; maxYears: string; salary: string; employmentType: 'Full time' | 'Internship' | 'Part time' | 'Contract';
  description: string; applyHow: 'email' | 'link'; applyEmail: string; applyUrl: string; hrName: string; hrEmail: string;
};

const EMPTY: Form = {
  companyName: '', companyWebsite: '', title: '', location: '', workMode: 'onsite', minYears: '0', maxYears: '', salary: '',
  employmentType: 'Full time', description: '', applyHow: 'email', applyEmail: '', applyUrl: '', hrName: '', hrEmail: '',
};

/** Employer job posting: the form, then the code emailed to their work address. */
export function PostJobForm() {
  const [f, setF] = useState<Form>(EMPTY);
  const [step, setStep] = useState<'form' | 'code' | 'done'>('form');
  const [postId, setPostId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = <K extends keyof Form>(k: K) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/post-job', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...f, minYears: Number(f.minYears) || 0, maxYears: f.maxYears === '' ? null : Number(f.maxYears),
          applyEmail: f.applyHow === 'email' ? f.applyEmail : '', applyUrl: f.applyHow === 'link' ? f.applyUrl : '',
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? 'Could not post the job.'); return; }
      setPostId(j.id); setStep('code');
    } catch { setErr('Check your connection and try again.'); } finally { setBusy(false); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/post-job/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: postId, code }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? 'Could not verify the code.'); return; }
      setStep('done');
    } catch { setErr('Check your connection and try again.'); } finally { setBusy(false); }
  }

  if (step === 'done') {
    return (
      <div className="card pj-done">
        <CircleCheck />
        <h2>Your job is live</h2>
        <p>Candidates whose resumes fit will see it in their feed and job alerts. It stays up for 30 days.</p>
        <button type="button" className="btn btn-ghost" onClick={() => { setF(EMPTY); setStep('form'); setCode(''); }}>Post another job</button>
      </div>
    );
  }

  if (step === 'code') {
    return (
      <form className="card pj-code" onSubmit={verify}>
        <MailCheck />
        <h2>Check your work email</h2>
        <p>We sent a 6-digit code to <b>{f.hrEmail}</b>. It proves the job comes from {f.companyName}. The code works for 15 minutes.</p>
        <input className="input pj-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" aria-label="Code from the email" />
        {err && <p className="msg msg-err" role="alert">{err}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Publish the job'}</button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setStep('form'); setErr(''); }}>Change the details</button>
      </form>
    );
  }

  return (
    <form className="card pj-form" onSubmit={submit}>
      <div className="card-head"><h2>The role</h2></div>
      <div className="card-body">
        <div className="row-2">
          <label className="field"><span className="label">Job title</span><input className="input" required value={f.title} onChange={set('title')} placeholder="Data Analyst - Fresher" /></label>
          <label className="field"><span className="label">Type</span>
            <select className="input" value={f.employmentType} onChange={set('employmentType')}>
              {['Full time', 'Internship', 'Part time', 'Contract'].map((x) => <option key={x}>{x}</option>)}
            </select></label>
        </div>
        <div className="row-2">
          <label className="field"><span className="label">Location</span><input className="input" required value={f.location} onChange={set('location')} placeholder="Hyderabad, India" /></label>
          <label className="field"><span className="label">Work mode</span>
            <select className="input" value={f.workMode} onChange={set('workMode')}>
              <option value="onsite">On-site</option><option value="hybrid">Hybrid</option><option value="remote">Remote</option>
            </select></label>
        </div>
        <div className="row-3">
          <label className="field"><span className="label">Min experience (years)</span><input className="input" type="number" min={0} max={30} value={f.minYears} onChange={set('minYears')} /></label>
          <label className="field"><span className="label">Max <span className="opt">optional</span></span><input className="input" type="number" min={0} max={40} value={f.maxYears} onChange={set('maxYears')} /></label>
          <label className="field"><span className="label">Salary <span className="opt">optional</span></span><input className="input" value={f.salary} onChange={set('salary')} placeholder="₹3-5 LPA" /></label>
        </div>
        <label className="field"><span className="label">Description</span>
          <textarea className="input" required rows={7} value={f.description} onChange={set('description')}
            placeholder="What the person will do, the skills you need, eligible batches, and anything candidates should know." /></label>
        <div className="field">
          <span className="label">How candidates apply</span>
          <div className="seg" role="group" aria-label="How candidates apply">
            <button type="button" className={f.applyHow === 'email' ? 'on' : ''} onClick={() => setF((s) => ({ ...s, applyHow: 'email' }))}>By email</button>
            <button type="button" className={f.applyHow === 'link' ? 'on' : ''} onClick={() => setF((s) => ({ ...s, applyHow: 'link' }))}>Through a link</button>
          </div>
          {f.applyHow === 'email'
            ? <input className="input" style={{ marginTop: 8 }} type="email" required value={f.applyEmail} onChange={set('applyEmail')} placeholder="careers@yourcompany.com" />
            : <input className="input" style={{ marginTop: 8 }} type="url" required value={f.applyUrl} onChange={set('applyUrl')} placeholder="https://yourcompany.com/careers/data-analyst" />}
        </div>
      </div>
      <div className="card-head"><h2>Your company</h2></div>
      <div className="card-body">
        <div className="row-2">
          <label className="field"><span className="label">Company name</span><input className="input" required value={f.companyName} onChange={set('companyName')} placeholder="Acme Analytics" /></label>
          <label className="field"><span className="label">Company website</span><input className="input" required value={f.companyWebsite} onChange={set('companyWebsite')} placeholder="acme.com" /></label>
        </div>
        <div className="row-2">
          <label className="field"><span className="label">Your name</span><input className="input" required value={f.hrName} onChange={set('hrName')} placeholder="Priya Sharma" /></label>
          <label className="field"><span className="label">Your work email</span><input className="input" type="email" required value={f.hrEmail} onChange={set('hrEmail')} placeholder="priya@acme.com" /></label>
        </div>
        <p className="hint">We email a code to your work address to confirm the job is real. Personal Gmail or Yahoo addresses are not accepted, and jobs that charge candidates any fee are removed.</p>
        {err && <p className="msg msg-err" role="alert">{err}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending code…' : 'Send code and post'}</button>
        <p className="fine" style={{ marginTop: 10 }}>By posting you agree to the <Link href="/terms">terms of use</Link>.</p>
      </div>
    </form>
  );
}
