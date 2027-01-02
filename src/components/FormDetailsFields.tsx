'use client';

import { useState } from 'react';
import { Category } from '@/components/Category';
import { TagList } from '@/components/ProfileFields';
import { DEGREES, FIELDS, LANGUAGES, degreeIn, listed, type Group } from '@/lib/degrees';
import { after10Of, hasFirstDegree, type FormDetails } from '@/lib/form-details';


// Switching clears the answers that no longer apply, so nothing hidden is saved.
const NO_JOB = { currentCompany: '', currentTitle: '', currentSalary: '', experienceYears: '' };
const NO_INTERN = { internCompany: '', internRole: '', internMonths: '' };
const NO_UG = { ugSchool: '', ugDegree: '', ugYear: '', ugScore: '' };
const NO_INTER = { class12School: '', class12: '', class12Year: '' };
const NO_DIPLOMA = { diplomaSchool: '', diplomaBranch: '', diploma: '', diplomaYear: '' };

const INTER: (keyof FormDetails)[] = ['class12School', 'class12', 'class12Year'];
const DIPLOMA: (keyof FormDetails)[] = ['diplomaSchool', 'diplomaBranch', 'diploma', 'diplomaYear'];

/** A dropdown of everything common, with "Other" opening a box to type in. */
function Pick({ id, label, value, groups, match, placeholder, onChange }: {
  id: string; label: React.ReactNode; value: string; groups: Group[]; match: (v: string) => string | null; placeholder: string; onChange: (v: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const hit = match(value);
  const other = typing || (!!value && !hit);
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      <select id={id} className="input" value={other ? '~other' : hit ?? ''} onChange={(e) => {
        const v = e.target.value;
        setTyping(v === '~other');
        onChange(v === '~other' ? '' : v);
      }}>
        <option value="">Choose one</option>
        {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.items.map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>)}
        <option value="~other">Other, type it</option>
      </select>
      {other && <input type="text" className="input" aria-label={`${typeof label === 'string' ? label : 'Other'}, typed`} maxLength={120} placeholder={placeholder} value={value} onChange={(e) => { setTyping(true); onChange(e.target.value); }} />}
    </div>
  );
}

/** Languages, added one at a time and kept as one line of text. */
function Languages({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const have = value.split(/,|\band\b|&/i).map((x) => x.trim()).filter(Boolean);
  const set = (xs: string[]) => onChange(xs.join(', '));
  const add = () => { const v = draft.trim(); if (v && !have.some((x) => x.toLowerCase() === v.toLowerCase())) set([...have, v]); setDraft(''); setTyping(false); };
  return (
    <div className="field">
      <label className="label" htmlFor="fd-languages">Languages you speak</label>
      <TagList items={have} remove={(v) => set(have.filter((x) => x !== v))} />
      <select id="fd-languages" className="input" value="" onChange={(e) => { const v = e.target.value; if (v === '~other') setTyping(true); else if (v) set([...have, v]); }}>
        <option value="">Add a language</option>
        {LANGUAGES.filter((x) => !have.some((h) => h.toLowerCase() === x.toLowerCase())).map((x) => <option key={x} value={x}>{x}</option>)}
        <option value="~other">Other, type it</option>
      </select>
      {typing && (
        <div className="inline-add">
          <input type="text" className="input" aria-label="Language, typed" maxLength={40} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <button type="button" className="btn btn-ghost" disabled={!draft.trim()} onClick={add}>Add</button>
        </div>
      )}
    </div>
  );
}

/** Setup step for what forms ask and resumes leave out. All optional. */
export function FormDetailsFields({ value, onChange }: { value: FormDetails; onChange: (patch: Partial<FormDetails>) => void }) {
  const box = (k: keyof FormDetails, label: React.ReactNode, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label className="label" htmlFor={`fd-${k}`}>{label}</label>
      <input id={`fd-${k}`} type="text" className="input" value={value[k]} onChange={(e) => onChange({ [k]: e.target.value })} {...props} />
    </div>
  );
  const select = (k: string, label: string, current: string, options: [string, string][], pick: (v: string) => void) => (
    <div className="field">
      <label className="label" htmlFor={`fd-${k}`}>{label}</label>
      <select id={`fd-${k}`} className="input" value={current} onChange={(e) => pick(e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>
  );
  const after10 = after10Of(value);
  const count = (keys: (keyof FormDetails)[]) => {
    const n = keys.filter((k) => value[k]).length;
    return { note: n === keys.length ? 'Done' : n ? `${n} of ${keys.length}` : 'Optional', done: n === keys.length };
  };
  return (
    <div className="cats">
      <Category group="form-details" title="College" {...count(['school', 'degree', 'discipline', 'eduStart', 'eduEnd', 'cgpa'])} defaultOpen>
      {box('school', 'College or university', { placeholder: 'Osmania University', maxLength: 160 })}
      <div className="row-2">
        <Pick id="fd-degree" label="Highest degree" value={value.degree} groups={DEGREES} match={degreeIn} placeholder="Name of your degree" onChange={(v) => onChange({ degree: v, ...(hasFirstDegree({ ...value, degree: v }) ? {} : NO_UG) })} />
        <Pick id="fd-discipline" label="Field of study" value={value.discipline} groups={FIELDS} match={(v) => listed(FIELDS, v)} placeholder="Your subject or branch" onChange={(v) => onChange({ discipline: v })} />
        {box('eduStart', 'Started', { type: 'month' })}
        {box('eduEnd', 'Finished, or expected', { type: 'month' })}
      </div>
      {box('cgpa', 'CGPA or percentage', { placeholder: '8.2 or 78%', maxLength: 20 })}
      </Category>

      {hasFirstDegree(value) && (
        <Category group="form-details" title="Bachelor's degree" {...count(['ugSchool', 'ugDegree', 'ugYear', 'ugScore'])}>
          {box('ugSchool', 'College or university', { placeholder: 'Osmania University', maxLength: 160 })}
          <div className="row-2">
            <Pick id="fd-ugDegree" label="Degree" value={value.ugDegree} groups={DEGREES.filter((g) => g.level === 'bachelor')} match={(v) => listed(DEGREES, v)} placeholder="Name of your degree" onChange={(v) => onChange({ ugDegree: v })} />
            {box('ugYear', 'Year finished', { inputMode: 'numeric', placeholder: '2022', maxLength: 4 })}
          </div>
          {box('ugScore', 'CGPA or percentage', { placeholder: '8.2 or 78%', maxLength: 20 })}
        </Category>
      )}

      <Category group="form-details" title="Intermediate or diploma" {...count(after10 === 'intermediate' ? INTER : after10 === 'diploma' ? DIPLOMA : after10 === 'both' ? [...INTER, ...DIPLOMA] : ['after10'])}>
      {select('after10', 'What did you study?', after10, [['', 'Choose one'], ['intermediate', 'Intermediate (Class 12)'], ['diploma', 'Diploma'], ['both', 'Both']],
        (v) => onChange({ after10: v as FormDetails['after10'], ...(v === 'diploma' ? NO_INTER : v === 'intermediate' ? NO_DIPLOMA : v === '' ? { ...NO_INTER, ...NO_DIPLOMA } : {}) }))}
      {(after10 === 'intermediate' || after10 === 'both') && (
        <>
          {box('class12School', 'Junior college or school', { placeholder: 'Narayana Junior College', maxLength: 160 })}
          <div className="row-2">
            {box('class12', 'Intermediate %', { inputMode: 'decimal', placeholder: '92.5' })}
            {box('class12Year', 'Intermediate year', { inputMode: 'numeric', placeholder: '2020', maxLength: 4 })}
          </div>
        </>
      )}
      {(after10 === 'diploma' || after10 === 'both') && (
        <>
          <div className="row-2">
            {box('diplomaSchool', 'Diploma college', { placeholder: 'Government Polytechnic', maxLength: 160 })}
            <Pick id="fd-diplomaBranch" label="Diploma branch" value={value.diplomaBranch} groups={FIELDS.slice(0, 3)} match={(v) => listed(FIELDS.slice(0, 3), v)} placeholder="Your branch" onChange={(v) => onChange({ diplomaBranch: v })} />
            {box('diploma', 'Diploma %', { inputMode: 'decimal', placeholder: '85' })}
            {box('diplomaYear', 'Diploma year', { inputMode: 'numeric', placeholder: '2021', maxLength: 4 })}
          </div>
        </>
      )}

      </Category>

      <Category group="form-details" title="Class 10" {...count(['class10School', 'class10', 'class10Year'])}>
      {box('class10School', 'School', { placeholder: 'Name of your school', maxLength: 160 })}
      <div className="row-2">
        {box('class10', 'Class 10 %', { inputMode: 'decimal', placeholder: '95' })}
        {box('class10Year', 'Class 10 year', { inputMode: 'numeric', placeholder: '2018', maxLength: 4 })}
      </div>

      </Category>

      <Category group="form-details" title="Work experience" {...count(value.workStatus === 'working' ? ['workStatus', 'noticeDays', 'experienceYears', 'currentCompany', 'currentTitle', 'currentSalary'] : ['workStatus', 'noticeDays'])}>
      <div className="row-2">
        {select('workStatus', 'Fresher or experienced?', value.workStatus, [['', 'Choose one'], ['fresher', 'Fresher'], ['working', 'Experienced']],
          (v) => onChange({ workStatus: v as FormDetails['workStatus'], ...(v === 'fresher' ? NO_JOB : v === 'working' ? NO_INTERN : { ...NO_JOB, ...NO_INTERN }) }))}
        {select('noticeDays', 'When can you join?', value.noticeDays, [['', 'Choose one'], ['0', 'Immediately'], ['7', 'After 1 week'], ['15', 'After 15 days'], ['30', 'After 30 days'], ['45', 'After 45 days'], ['60', 'After 60 days'], ['90', 'After 90 days']],
          (v) => onChange({ noticeDays: v }))}
      </div>
      {value.workStatus === 'fresher' && (
        <>
          <p className="fine" style={{ marginBottom: 12 }}>Did an internship? Add it here. Leave it empty if not.</p>
          <div className="row-2">
            {box('internCompany', <>Internship company <span className="opt">optional</span></>, { placeholder: 'Company name', maxLength: 120 })}
            {box('internRole', <>Internship role <span className="opt">optional</span></>, { placeholder: 'AI Engineer Intern', maxLength: 120 })}
          </div>
          {box('internMonths', <>How many months <span className="opt">optional</span></>, { inputMode: 'decimal', placeholder: '3' })}
        </>
      )}
      {value.workStatus === 'working' && (
        <div className="row-2">
          {box('experienceYears', 'Total years of experience', { inputMode: 'decimal', placeholder: '2.5' })}
          {box('currentCompany', 'Current company', { autoComplete: 'organization', maxLength: 120 })}
          {box('currentTitle', 'Current job title', { autoComplete: 'organization-title', maxLength: 120 })}
          {box('currentSalary', 'Current salary', { placeholder: '₹6,00,000', maxLength: 40 })}
        </div>
      )}

      </Category>

      <Category group="form-details" title="Personal and links" {...count(['dob', 'languages', 'github', 'portfolio'])}>
      <div className="row-2">
        {box('dob', 'Date of birth', { type: 'date', autoComplete: 'bday' })}
        <Languages value={value.languages} onChange={(v) => onChange({ languages: v.slice(0, 200) })} />
        {box('github', 'GitHub link', { type: 'url', placeholder: 'https://github.com/you' })}
        {box('portfolio', 'Portfolio or website', { type: 'url', placeholder: 'https://' })}
      </div>
      <p className="fine">Your date of birth{value.workStatus === 'working' ? ' and current salary go' : ' goes'} into a form only when that form requires it.</p>
      </Category>
    </div>
  );
}
