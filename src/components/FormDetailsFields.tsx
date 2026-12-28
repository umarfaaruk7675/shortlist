'use client';

import { Category } from '@/components/Category';
import { after10Of, type FormDetails } from '@/lib/form-details';

const DEGREES = ['B.Tech', 'B.E', 'B.Sc', 'B.Com', 'BBA', 'BCA', 'BA', 'M.Tech', 'M.Sc', 'MCA', 'MBA', 'M.Com', 'MA', 'Ph.D', 'Diploma', 'Intermediate'];

// Switching clears the answers that no longer apply, so nothing hidden is saved.
const NO_JOB = { currentCompany: '', currentTitle: '', currentSalary: '', experienceYears: '' };
const NO_INTERN = { internCompany: '', internRole: '', internMonths: '' };
const NO_INTER = { class12School: '', class12: '', class12Year: '' };
const NO_DIPLOMA = { diplomaSchool: '', diplomaBranch: '', diploma: '', diplomaYear: '' };

const INTER: (keyof FormDetails)[] = ['class12School', 'class12', 'class12Year'];
const DIPLOMA: (keyof FormDetails)[] = ['diplomaSchool', 'diplomaBranch', 'diploma', 'diplomaYear'];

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
        {box('degree', 'Degree', { placeholder: 'B.Tech', list: 'fd-degrees', maxLength: 120 })}
        {box('discipline', 'Field of study', { placeholder: 'Computer Science', maxLength: 120 })}
        {box('eduStart', 'Started', { type: 'month' })}
        {box('eduEnd', 'Finished, or expected', { type: 'month' })}
      </div>
      <datalist id="fd-degrees">{DEGREES.map((d) => <option key={d} value={d} />)}</datalist>
      {box('cgpa', 'CGPA or percentage', { placeholder: '8.2 or 78%', maxLength: 20 })}

      </Category>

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
            {box('diplomaBranch', 'Diploma branch', { placeholder: 'Electronics', maxLength: 120 })}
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
        {select('noticeDays', 'When can you join?', value.noticeDays, [['', 'Choose one'], ['0', 'Immediately'], ['15', 'After 15 days'], ['30', 'After 30 days'], ['60', 'After 60 days'], ['90', 'After 90 days']],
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
        {box('languages', 'Languages you speak', { placeholder: 'English, Telugu, Hindi', maxLength: 200 })}
        {box('github', 'GitHub link', { type: 'url', placeholder: 'https://github.com/you' })}
        {box('portfolio', 'Portfolio or website', { type: 'url', placeholder: 'https://' })}
      </div>
      <p className="fine">Your date of birth{value.workStatus === 'working' ? ' and current salary go' : ' goes'} into a form only when that form requires it.</p>
      </Category>
    </div>
  );
}
