'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Category } from '@/components/Category';
import { FormDetailsFields } from '@/components/FormDetailsFields';
import { AddressFields, ContactFields, PREF_QUESTIONS, PreferenceFields, WorkFields, type Contact, type WorkCountry } from '@/components/ProfileFields';
import { resolveWork } from '@/lib/work-auth';
import { monthName } from '@/lib/education';
import { after10Of, fillGaps, hasFirstDegree, type FormDetails } from '@/lib/form-details';

const say = (v: boolean | null) => (v === true ? 'Yes' : v === false ? 'No' : 'Not answered');

export function Rows({ rows }: { rows: [string, string][] }) {
  return <dl className="deflist">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? undefined : 'none'}>{v || 'Not added'}</dd></div>)}</dl>;
}

/**
 * One category of Profile: what is saved, and the same boxes in place when
 * Edit is pressed. Only this category is sent and saved.
 */
function Section({ title, note, done, view, form, payload, onCancel, onField }: {
  title: string; note?: string; done?: boolean; view: ReactNode; form: ReactNode;
  payload: () => Record<string, unknown>; onCancel: () => void; onField?: (field: string) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    const res = await fetch('/api/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload()) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) { setErr(j.error ?? 'Could not save. Check your connection.'); if (j.field) onField?.(String(j.field)); return; }
    setEditing(false); setSaved(true);
    router.refresh();
  }

  return (
    <Category group="profile" title={title} note={note} done={done}>
      {editing ? (
        <form className="pf" noValidate onSubmit={(e) => void save(e)}>
          {form}
          {err && <p className="msg msg-err" role="alert">{err}</p>}
          <div className="pf-foot">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => { onCancel(); setErr(''); setEditing(false); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          {view}
          <div className="pf-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onCancel(); setSaved(false); setEditing(true); }}>Edit</button>
            {saved && <span className="pf-saved" role="status">Saved</span>}
          </div>
        </>
      )}
    </Category>
  );
}

export function ContactSection({ seed, email }: { seed: Contact; email: string }) {
  const [f, setF] = useState(seed);
  const change = (p: Partial<Contact>) => setF((x) => ({ ...x, ...p }));
  const address = [seed.addressLine, seed.city, seed.state, seed.postalCode, seed.country].filter(Boolean).join(', ');
  return (
    <Section
      title="Contact and address" note={seed.fullName && seed.phone && address ? 'Added' : 'Incomplete'} done={!!(seed.fullName && seed.phone && address)}
      view={<Rows rows={[['Name', seed.fullName], ['Email', email], ['Phone', seed.phone], ['Address', address], ['LinkedIn', seed.linkedinUrl], ['Expected salary', seed.expectedSalary]]} />}
      form={<><ContactFields f={f} onChange={change} /><AddressFields f={f} onChange={change} /><p className="fine">Your email is the one you sign in with: {email}</p></>}
      payload={() => ({ section: 'contact', ...f })} onCancel={() => setF(seed)}
    />
  );
}

export function WorkSection({ citizenship: c0, countries: w0, answers: a0 }: { citizenship: string[]; countries: WorkCountry[]; answers: Record<string, string> }) {
  const [citizenship, setCitizenship] = useState(c0);
  const [workCountries, setWorkCountries] = useState(w0);
  const [answers, setAnswers] = useState(a0);
  const shown = w0.map((c) => resolveWork(c, c0));
  return (
    <Section
      title="Work eligibility" note={w0.map((c) => c.country).slice(0, 2).join(', ') || 'Not set'} done={w0.length > 0}
      view={
        <>
          <Rows rows={[
            ['Citizenship', c0.join(', ')],
            ...shown.map((c): [string, string] => [`Work in ${c.country}`, [`Authorised: ${say(c.authorized)}`, `needs sponsorship: ${say(c.needsSponsorship)}`, c.basis].filter(Boolean).join(', ')]),
            ...PREF_QUESTIONS.map((q): [string, string] => [q.q.replace(/\?$/, ''), a0[q.id] ?? '']),
          ]} />
          <p className="fine">Veteran, gender, race and disability questions are never answered on your behalf.</p>
        </>
      }
      form={
        <>
          <WorkFields citizenship={citizenship} setCitizenship={setCitizenship} workCountries={workCountries} setWorkCountries={setWorkCountries} />
          <PreferenceFields answers={answers} onChange={(id, v) => setAnswers((x) => ({ ...x, [id]: v }))} />
        </>
      }
      payload={() => ({ section: 'work', citizenship, workCountries, answers })}
      onCancel={() => { setCitizenship(c0); setWorkCountries(w0); setAnswers(a0); }}
    />
  );
}

export function DetailsSection({ seed: fd, fromResume }: { seed: FormDetails; fromResume: Partial<FormDetails> }) {
  const [details, setDetails] = useState(fd);
  const pct = (v: string) => v && `${v}%`;
  const line = (...xs: string[]) => xs.filter(Boolean).join(', ');
  const month = (v: string) => { const [y, m] = v.split('-').map(Number); return y && m ? `${monthName(m).slice(0, 3)} ${y}` : ''; };
  const studied = after10Of(fd);
  // Everything a form may ask, so what is missing is easy to see.
  const groups: [string, [string, string][]][] = [
    ['College', [
      ['College', fd.school], ['Highest degree', line(fd.degree, fd.discipline)],
      ['Dates', fd.eduStart || fd.eduEnd ? `${month(fd.eduStart) || '?'} to ${month(fd.eduEnd) || '?'}` : ''], ['CGPA or percentage', fd.cgpa],
      ...(hasFirstDegree(fd) ? [["Bachelor's degree", line(fd.ugDegree, fd.ugSchool, fd.ugScore, fd.ugYear)] as [string, string]] : []),
    ]],
    ['Before college', [
      ...(studied === 'diploma' ? [] : [['Intermediate', line(fd.class12School, pct(fd.class12), fd.class12Year)] as [string, string]]),
      ...(studied === 'diploma' || studied === 'both' ? [['Diploma', line(fd.diplomaBranch, fd.diplomaSchool, pct(fd.diploma), fd.diplomaYear)] as [string, string]] : []),
      ['Class 10', line(fd.class10School, pct(fd.class10), fd.class10Year)],
    ]],
    ['Work', [
      ['Experience', fd.workStatus === 'fresher' ? 'Fresher' : fd.experienceYears ? `${fd.experienceYears} years` : fd.workStatus === 'working' ? 'Experienced' : ''],
      ...(fd.workStatus === 'fresher' ? [['Internship', line(fd.internRole, fd.internCompany, fd.internMonths && `${fd.internMonths} months`)] as [string, string]]
        : [['Current job', line(fd.currentTitle, fd.currentCompany)], ['Current salary', fd.currentSalary]] as [string, string][]),
      ['Can join', fd.noticeDays && (fd.noticeDays === '0' ? 'Immediately' : `After ${fd.noticeDays} days`)],
    ]],
    ['Personal and links', [
      ['Date of birth', fd.dob && fd.dob.split('-').reverse().join('/')], ['Languages', fd.languages], ['GitHub', fd.github], ['Portfolio', fd.portfolio],
    ]],
  ];
  const all = groups.flatMap(([, r]) => r);
  const missing = all.filter(([, v]) => !v).length;
  return (
    <Section
      title="Education and work" note={missing === 0 ? 'Complete' : `${missing} not added`} done={missing === 0}
      view={groups.map(([name, rows]) => <div className="pgroup" key={name}><h3>{name}</h3><Rows rows={rows} /></div>)}
      form={<FormDetailsFields value={details} onChange={(p) => setDetails((d) => ({ ...d, ...p }))} />}
      payload={() => ({ section: 'details', details })}
      onCancel={() => setDetails(fillGaps(fd, fromResume))}
      // Open the category the bad value is in, so it can be seen.
      onField={(k) => { const el = document.getElementById(`fd-${k}`); el?.closest('details')?.setAttribute('open', ''); el?.focus(); }}
    />
  );
}

/** What employers see the resume called. */
export function FileName({ current }: { current: string }) {
  const router = useRouter();
  const [name, setName] = useState(current.replace(/\.pdf$/, ''));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const res = await fetch('/api/profile', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ section: 'file', name }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (res?.ok && j.fileName) setName(String(j.fileName).replace(/\.pdf$/, ''));
    setMsg(res?.ok ? { ok: true, text: 'Saved. New applications use this name.' } : { ok: false, text: 'Could not save that. Try again.' });
    if (res?.ok) router.refresh();
  }
  return (
    <form className="field filename" onSubmit={(e) => void save(e)}>
      <label className="label" htmlFor="file-name">File name employers see</label>
      <div className="inline-add">
        <span className="suffix"><input id="file-name" className="input" maxLength={80} value={name} onChange={(e) => { setName(e.target.value); setMsg(null); }} placeholder="Your_Name_Resume" /><i>.pdf</i></span>
        <button type="submit" className="btn btn-ghost" disabled={busy || name === current.replace(/\.pdf$/, '')}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      {msg ? <span className={msg.ok ? 'pf-saved' : 'msg-err'} role="status">{msg.text}</span> : <span className="hint">Leave it empty to use your own name.</span>}
    </form>
  );
}
