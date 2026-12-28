'use client';

import type { FormDetails } from '@/lib/form-details';

const DEGREES = ['B.Tech', 'B.E', 'B.Sc', 'B.Com', 'BBA', 'BCA', 'BA', 'M.Tech', 'M.Sc', 'MCA', 'MBA', 'M.Com', 'MA', 'Ph.D', 'Diploma', 'Intermediate'];

/** Setup step for what forms ask and resumes leave out. All optional. */
export function FormDetailsFields({ value, onChange }: { value: FormDetails; onChange: (patch: Partial<FormDetails>) => void }) {
  const box = (k: keyof FormDetails, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label className="label" htmlFor={`fd-${k}`}>{label}</label>
      <input id={`fd-${k}`} type="text" className="input" value={value[k]} onChange={(e) => onChange({ [k]: e.target.value })} {...props} />
    </div>
  );
  return (
    <>
      <h3 className="ob-sub">Highest education</h3>
      {box('school', 'College or university', { placeholder: 'Osmania University', maxLength: 160 })}
      <div className="row-2">
        {box('degree', 'Degree', { placeholder: 'B.Tech', list: 'fd-degrees', maxLength: 120 })}
        {box('discipline', 'Field of study', { placeholder: 'Computer Science', maxLength: 120 })}
        {box('eduStart', 'Started', { type: 'month' })}
        {box('eduEnd', 'Finished, or expected', { type: 'month' })}
      </div>
      <datalist id="fd-degrees">{DEGREES.map((d) => <option key={d} value={d} />)}</datalist>
      {box('cgpa', 'CGPA or percentage', { placeholder: '8.2 or 78%', maxLength: 20 })}

      <h3 className="ob-sub">Diploma <span className="opt muted">if you did one</span></h3>
      {box('diplomaSchool', 'Diploma college', { placeholder: 'Government Polytechnic, Hyderabad', maxLength: 160 })}
      {box('diplomaBranch', 'Branch', { placeholder: 'Electronics and Communication', maxLength: 120 })}
      <div className="row-2">
        {box('diploma', 'Diploma %', { inputMode: 'decimal', placeholder: '85' })}
        {box('diplomaYear', 'Diploma year', { inputMode: 'numeric', placeholder: '2021', maxLength: 4 })}
      </div>

      <h3 className="ob-sub">Class 12 / Intermediate</h3>
      {box('class12School', 'School or junior college', { placeholder: 'Narayana Junior College', maxLength: 160 })}
      <div className="row-2">
        {box('class12', 'Class 12 / Intermediate %', { inputMode: 'decimal', placeholder: '92.5' })}
        {box('class12Year', 'Class 12 year', { inputMode: 'numeric', placeholder: '2020', maxLength: 4 })}
      </div>

      <h3 className="ob-sub">Class 10</h3>
      {box('class10School', 'School', { placeholder: 'Name of your school', maxLength: 160 })}
      <div className="row-2">
        {box('class10', 'Class 10 %', { inputMode: 'decimal', placeholder: '95' })}
        {box('class10Year', 'Class 10 year', { inputMode: 'numeric', placeholder: '2018', maxLength: 4 })}
      </div>

      <h3 className="ob-sub">Work</h3>
      <div className="row-2">
        {box('experienceYears', 'Total years of experience', { inputMode: 'decimal', placeholder: '0 if you are a fresher' })}
        <div className="field">
          <label className="label" htmlFor="fd-noticeDays">Notice period</label>
          <select id="fd-noticeDays" className="input" value={value.noticeDays} onChange={(e) => onChange({ noticeDays: e.target.value })}>
            <option value="">Not set</option>
            <option value="0">I can join immediately</option>
            {['15', '30', '60', '90'].map((d) => <option key={d} value={d}>{d} days</option>)}
          </select>
        </div>
        {box('currentCompany', 'Current company', { autoComplete: 'organization', maxLength: 120 })}
        {box('currentTitle', 'Current job title', { autoComplete: 'organization-title', maxLength: 120 })}
      </div>
      {box('currentSalary', 'Current salary', { placeholder: '₹6,00,000', maxLength: 40 })}

      <h3 className="ob-sub">About you</h3>
      <div className="row-2">
        {box('dob', 'Date of birth', { type: 'date', autoComplete: 'bday' })}
        {box('languages', 'Languages you speak', { placeholder: 'English, Telugu, Hindi', maxLength: 200 })}
        {box('github', 'GitHub link', { type: 'url', placeholder: 'https://github.com/you' })}
        {box('portfolio', 'Portfolio or website', { type: 'url', placeholder: 'https://' })}
      </div>
      <p className="fine">Your date of birth and current salary go into a form only when that form will not accept an application without them.</p>
    </>
  );
}
