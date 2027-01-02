import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FILLING_NOTE, flowNote, flowOf, isWorking } from '../src/lib/flow';
import { resolveWork } from '../src/lib/work-auth';
import { DEGREES, FIELDS, degreeIn, listed } from '../src/lib/degrees';
import { levelOf } from '../src/lib/education';
import { isOtherSchool } from '../worker/answers';
import { resumeFileName } from '../src/lib/resume/file-name';
import { resumeFor } from '../worker/resume-file';
import { readyToSend } from '../src/lib/ready';
import { isFormHost, jobKey } from '../src/lib/extension';
import { isPublic } from '../src/lib/routes';
import { analyzeJd, inventoryResume } from '../src/lib/match/keywords';
import { listJobsSafe } from '../src/lib/ats/connectors';
import { educationFacts, pickDegree, pickNamed } from '../src/lib/education';
import { checkAnswer, isPersonal, looksReusable, questionKey } from '../src/lib/form-answers';
import { after10Of, ageOn, detailsFromResume, educationFor, emptyDetails, readDetails } from '../src/lib/form-details';
import { decide, pickRange, salaryAs } from '../worker/answers';
import { jobFitsCountries } from '../src/lib/geo';
import { candidateTitle, coverageFor, readCandidate, scoreBatch, scoreJob } from '../src/lib/match/pipeline';
import { saveDefaultResume } from '../src/lib/resume/save';

async function main() {
  // A skill whose first hit sits inside a longer one must still be found.
  const inv = inventoryResume('Skills: JavaScript and Java, Selenium WebDriver');
  assert.ok(inv.has('java'), `java missing from ${[...inv.keys()].join(', ')}`);
  assert.ok(inv.has('javascript'));
  assert.ok(!inventoryResume('Skills: JavaScript only').has('java'));

  // Adzuna credentials must never reach an error message.
  process.env.ADZUNA_APP_ID = 'secretid'; process.env.ADZUNA_APP_KEY = 'secretkey';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
  const r = await listJobsSafe('adzuna', 'in/it-jobs');
  globalThis.fetch = realFetch;
  assert.ok(r.error, 'expected an error');
  assert.ok(!/secretid|secretkey/.test(r.error!), `leaked: ${r.error}`);

  // New text drops the old builder draft and file; same text keeps both.
  const run = async (text: string) => {
    let patch: Record<string, unknown> = {};
    const sb = { from: () => {
      const q: Record<string, unknown> = {};
      q.select = () => q; q.eq = () => q;
      q.maybeSingle = async () => ({ data: { id: '1', parsed_text: 'old', parsed: { builder: { a: 1 } } }, error: null });
      q.update = (p: Record<string, unknown>) => { patch = p; return { eq: async () => ({ error: null }) }; };
      return q;
    } };
    await saveDefaultResume(sb as never, 'u', { parsed_text: text, parsed: { skills: [] } });
    return patch;
  };
  assert.deepEqual(await run('old'), { parsed: { builder: { a: 1 }, skills: [] } });
  assert.deepEqual(await run('new'), { parsed_text: 'new', parsed: { skills: [] }, storage_path: 'inline:u' });
  // Relevance comes from the description and resume, not the title.
  const crit = { titles: ['AI Engineer'], regions: [], remoteOnly: false, minMatchScore: 60, maxJobAgeDays: 0, excludedCompanies: [] };
  const cv = 'AI Engineer\nSkills: Python, PyTorch, TensorFlow, NLP, Docker, SQL\nMachine Learning Intern Jan 2026 - Jun 2026';
  const pad = ' We are a growing team and offer good benefits to everyone who joins us in the office.';
  const job = (title: string, d: string) => ({ id: title, title, descriptionText: d + pad, location: 'Hyderabad, India', isRemote: false, companyName: 'X', postedAt: null });
  const got = scoreBatch([
    job('Machine Learning Engineer', 'Requirements\nPython, PyTorch and NLP experience'),
    job('Applied Modelling Associate', 'Requirements\nPython, TensorFlow and NLP'),
    job('Commissioning Engineer', 'Requirements\nSite commissioning of electrical panels'),
    job('AI Product Designer', 'Requirements\nStrong visual design portfolio'),
    job('AI Reviewer', 'Requirements\nPython basics'),
    job('Java Engineer', 'Requirements\nJava, Spring Boot, Kafka, Oracle, SQL'),
  ], cv, 'AI Engineer', crit);
  const by = new Map(got.map((m) => [m.jobId, m]));
  assert.ok(by.get('Machine Learning Engineer')?.autoApplyEligible, 'same role, other title');
  assert.ok(by.get('Applied Modelling Associate')?.autoApplyEligible, 'title unlike the wanted one, description fits');
  for (const no of ['Commissioning Engineer', 'AI Product Designer', 'Java Engineer']) assert.ok(!by.has(no), `${no} should not match`);
  assert.equal(by.get('AI Reviewer')?.autoApplyEligible ?? false, false, 'one shared skill is never sent unseen');
  // Remote roles tied to a place are not open to someone in India.
  for (const l of ['Remote', 'remote ', '100% Remote', 'Fully remote', 'Remote - India', 'Remote, APAC', 'Remote - Global', 'Remote (Work from home)', '']) assert.ok(jobFitsCountries(l, true, ['India']), l);
  for (const l of ['Remote - MX', 'Remote, Iowa', 'Remote UT', 'Remote - MD', 'Remote, AMER', 'North Dakota-Remote', 'Remote - US', 'Remote, Uruguay']) assert.ok(!jobFitsCountries(l, true, ['India']), l);
  // Contact details never land in a question about skills.
  const me = { firstName: 'Ada', lastName: 'L', fullName: 'Ada L', email: 'a@b.c', phone: '+91 1', city: 'Pune', state: 'MH', country: 'India', postalCode: '1', addressLine: 'x', linkedinUrl: 'li', websiteUrl: 'web', expectedSalary: '', workCountries: [], answers: { inPerson: 'Yes' }, jobCountry: 'India' };
  const ask = (label: string) => decide({ label, kind: 'text', required: true, options: [] }, me);
  for (const q of ['Have you deployed models on mobile, edge, or other resource-constrained hardware?', 'Describe your email marketing experience', 'How many years of GitHub experience do you have?', 'Which resource would you need?', 'Are you comfortable with Microsoft Office?', 'Experience working across regions, city and state projects'])
    assert.equal(ask(q).action, 'stop', q);
  for (const [q, v] of [['Phone number', '+91 1'], ['Mobile', '+91 1'], ['Mobile number *', '+91 1'], ['Email', 'a@b.c'], ['Which country are you currently based in?', 'India'], ['City', 'Pune'], ['Name', 'Ada L'], ['Portfolio website', 'web']] as const) {
    const d = ask(q); assert.ok(d.action === 'fill' && d.value === v, q);
  }
  // Education read from resume wording, matched to a form's own list.
  const degrees = ["Associate's Degree", "Bachelor's Degree", "Master's Degree", 'Master of Business Administration (M.B.A.)', 'Doctor of Philosophy (Ph.D.)'];
  for (const [d, want] of [['B.Tech in CSE', "Bachelor's Degree"], ['M.Sc Data Analytics', "Master's Degree"], ['MBA', 'Master of Business Administration (M.B.A.)'], ['Diploma in EEE', "Associate's Degree"], ['Ph.D. in Physics', 'Doctor of Philosophy (Ph.D.)']] as const)
    assert.equal(pickDegree(degrees, educationFacts([{ degree: d, school: 'X' }])!), want, d);
  assert.equal(educationFacts([{ degree: 'B.Tech in CSE', school: 'X', end: '06/2024' }])!.discipline, 'Computer Science');
  assert.equal(educationFacts([{ degree: 'B.Tech', school: 'X', end: '06/2024' }])!.endMonth, 6);
  assert.equal(pickNamed(['Indian Institute of Technology Delhi', 'Indian Institute of Technology Bombay'], 'Indian Institute of Technology Hyderabad'), null);
  assert.equal(ask('Do you have a degree in engineering?').action, 'stop');

  // Saved answers: reused by wording, but never for demographics or consents.
  const saver = (label: string, kind: 'text' | 'radio' | 'checkbox', options: string[], extra: object) => decide({ label, kind, required: true, options }, { ...me, ...extra });
  const s1 = saver('Notice period (in days)?*', 'text', [], { saved: { [questionKey('Notice period in days')]: '30' } });
  assert.ok(s1.action === 'fill' && s1.value === '30');
  assert.equal(saver('What is your gender?', 'radio', ['Male', 'Female'], { saved: { [questionKey('What is your gender?')]: 'Male' } }).action, 'stop');
  assert.equal(saver('What is your gender?', 'radio', ['Male', 'Female'], { given: { [questionKey('What is your gender?')]: 'Male' } }).action, 'fill');
  assert.equal(saver('I certify that this is true', 'checkbox', [], { saved: { [questionKey('I certify that this is true')]: 'Yes' } }).action, 'stop');
  assert.equal(saver('Shift?', 'radio', ['Day', 'Night'], { saved: { shift: 'Evening' } }).action, 'stop');
  const cq = { key: 'k', label: 'l', kind: 'choice' as const, options: ['A', 'B'], personal: false, reuse: true };
  assert.equal(checkAnswer(cq, 'C'), null);
  assert.equal(checkAnswer(cq, 'A'), 'A');
  assert.equal(checkAnswer({ ...cq, kind: 'multi' }, ['A', 'C']), null);
  assert.ok(!looksReusable('Why do you want to work at Acme?', 'text') && looksReusable('Notice period', 'text') && isPersonal('Are you a veteran?'));
  // Setup details: age, notice period, schooling, ranges.
  const det = { ...emptyDetails(), dob: '2002-05-10', noticeDays: '30', experienceYears: '1.5', class12: '92.5', class12Year: '2020', currentSalary: '6,00,000', github: 'https://github.com/a', currentCompany: 'Acme' };
  const q = (label: string, o: { kind?: 'text' | 'radio' | 'number' | 'checkbox'; required?: boolean; options?: string[] } = {}) =>
    decide({ label, kind: o.kind ?? (o.options ? 'radio' : 'text'), required: o.required ?? true, options: o.options ?? [] }, { ...me, details: det });
  const is = (d: ReturnType<typeof q>, v: string, m: string) => assert.ok(d.action === 'fill' && d.value === v, `${m}: ${JSON.stringify(d)}`);
  is(q('Date of birth'), '2002-05-10', 'iso');
  is(q('Date of Birth (DD/MM/YYYY) *'), '10/05/2002', 'dmy');
  assert.equal(q('Date of birth', { required: false }).action, 'skip');
  assert.equal(q('Current CTC', { required: false }).action, 'skip');
  is(q('Are you at least 18 years of age?', { options: ['Yes', 'No'] }), 'Yes', '18');
  is(q('Notice period', { options: ['Immediate', '15 days', '1 month', '2 months'] }), '1 month', 'months');
  is(q('What is your notice period (in days)?', { kind: 'number' }), '30', 'days');
  is(q('Total years of experience', { options: ['0-1 years', '1-3 years', '3+ years'] }), '1-3 years', 'range');
  is(q('12th percentage'), '92.5', '12th');
  is(q('Year of passing 12th'), '2020', '12th year');
  is(q('GitHub'), 'https://github.com/a', 'github');
  is(q('Current company'), 'Acme', 'company');
  for (const no of ['How many years of Python experience do you have?', 'Are you able to manage a team of at least 10?', 'Do you have at least 18 months of experience?', 'Is your notice period negotiable?']) assert.equal(q(no).action, 'stop', no);
  Object.assign(det, { diplomaSchool: 'Govt Polytechnic', diplomaBranch: 'ECE', diploma: '85', diplomaYear: '2021', class12School: 'Narayana', class10School: 'ZPHS' });
  is(q('Diploma college name'), 'Govt Polytechnic', 'diploma college');
  is(q('Diploma branch'), 'ECE', 'diploma branch');
  is(q('Diploma percentage'), '85', 'diploma score');
  is(q('Year of passing (Diploma)'), '2021', 'diploma year');
  is(q('10th school name'), 'ZPHS', '10th school');
  is(q('Intermediate college name'), 'Narayana', '12th school');
  assert.equal(q('12th / Diploma percentage').action, 'stop');
  assert.equal(q('Do you have a diploma?').action, 'stop');
  // Freshers: zero years, no made-up job; internships stated as internships.
  Object.assign(det, { workStatus: 'fresher', internCompany: 'Zeta', internRole: 'ML Intern', internMonths: '3' });
  is(q('Total years of experience', { options: ['Fresher', '1-3 years', '3+ years'] }), 'Fresher', 'fresher option');
  is(q('Total years of experience', { kind: 'number' }), '0', 'zero years');
  is(q('Current company'), 'Not applicable (fresher)', 'no company');
  assert.equal(q('Current company', { required: false }).action, 'skip');
  is(q('Do you have any internship experience?', { options: ['Yes', 'No'] }), 'Yes', 'interned');
  assert.equal(q('Do you have internship experience in Java?', { options: ['Yes', 'No'] }).action, 'stop');
  is(q('Internship duration (in months)', { kind: 'number' }), '3', 'months');
  Object.assign(det, { internCompany: '', internRole: '', internMonths: '' });
  assert.equal(q('Do you have any internship experience?', { options: ['Yes', 'No'] }).action, 'stop', 'left empty is not a no');
  assert.equal(after10Of({ ...emptyDetails(), class12: '90' }), 'intermediate');
  assert.equal(detailsFromResume('Ravi K\nEXPERIENCE\nML Intern, Zeta Jan 2026 - Mar 2026\n- Built models\nSKILLS\nPython').internRole, 'ML Intern');
  assert.equal(pickRange(['0-1', '1-3'], 1), null);
  assert.equal(readDetails({ dob: 'junk', school: 'X' }).dob, '');
  assert.equal(readDetails({ dob: 'junk', school: 'X' }).school, 'X');
  assert.equal(ageOn('2008-12-29', new Date(2026, 11, 28)), 17);
  const read = detailsFromResume('Asha R\nEDUCATION\nB.Tech in Computer Science, Osmania University Jun 2020 - May 2024\nSKILLS\nPython, SQL');
  assert.ok(/Osmania/.test(read.school ?? '') && read.eduEnd === '2024-05', JSON.stringify(read));
  assert.equal(educationFor({ ...emptyDetails(), school: 'JNTU', degree: 'M.Tech', eduEnd: '2025-06' }, null)!.endYear, 2025);
  // A citizen ticking "needs sponsorship" at home must not be sent to employers.
  const wc = { country: 'India', authorized: true, needsSponsorship: true, basis: 'Permanent resident' };
  assert.equal(resolveWork(wc, ['India']).needsSponsorship, false);
  assert.equal(resolveWork({ ...wc, basis: '' }, ['India']).needsSponsorship, false);
  assert.equal(resolveWork({ ...wc, basis: 'Work visa / permit' }, ['Nepal']).needsSponsorship, true);
  assert.equal(resolveWork({ ...wc, country: 'Germany', basis: 'Not authorised yet', needsSponsorship: false }, ['India']).authorized, null);

  // Indian forms ask the same few things in many ways.
  assert.equal(salaryAs('Expected CTC (in lakhs)', '\u20b912,00,000'), '12');
  assert.equal(salaryAs('Expected CTC in LPA', '6.5 LPA'), '6.5');
  assert.equal(salaryAs('What is your expected annual CTC in INR ?', '600000'), '600000');
  assert.equal(salaryAs('Expected monthly salary', '600000'), null);
  assert.equal(salaryAs('Expected salary (USD)', '600000'), null);
  assert.equal(salaryAs('Expected CTC in lakhs', 'negotiable'), null);
  {
    const me = { firstName: 'A', lastName: 'B', fullName: 'A B', email: 'a@b.c', phone: '1', city: 'Hyderabad', state: 'Telangana', country: 'India', postalCode: '', addressLine: '', linkedinUrl: '', websiteUrl: '',
      expectedSalary: '\u20b96,00,000', workCountries: [], answers: {}, jobCountry: 'India', details: { ...emptyDetails(), workStatus: 'fresher' as const, noticeDays: '0' } };
    const ask = (label: string, more: object = {}) => { const d = decide({ label, kind: 'text', required: true, options: [], ...more }, me); return 'value' in d ? d.value : d.action; };
    for (const l of ['Notice Period', 'Official Notice Period', 'What is your Notice Period / LWD?', 'What is your notice period with your current employer?', 'How soon can you join us?', 'How soon are you able to join if selected?']) assert.equal(ask(l), 'Immediate', l);
    assert.equal(ask('What is your total years of experience ?'), '0');
    assert.match(ask('What is your current annual CTC in INR ?'), /fresher/);
    assert.match(ask('What is your current CTC (Current Cost to Company)?'), /fresher/);
    assert.equal(ask('What is your expected annual CTC in INR ?', { kind: 'number' }), '600000');
    assert.equal(ask('What is your Current Location?', { kind: 'select', options: ['Bangalore', 'Hyderabad', 'Other'] }), 'Hyderabad');
    assert.equal(ask('How Much Experience in Java?'), 'stop');
    assert.equal(ask('Preferred Work Location'), 'stop');
    assert.equal(ask('Current Location'), 'Hyderabad, Telangana, India');
    assert.equal(ask('What is your total years of experience in Java?'), 'stop');
    assert.equal(ask('Can you negotiate your notice period?'), 'stop');
    me.details = { ...me.details, workStatus: 'working' as never, noticeDays: '30', experienceYears: '2' };
    assert.equal(ask('What is your Notice Period / LWD?'), 'stop', 'a last working day is a date we do not have');
    assert.equal(ask('How soon can you join?'), '30 days');
  }

  // The three steps follow what the worker records, and never claim a test run applied.
  const steps = (a: Parameters<typeof flowOf>[0]) => flowOf(a).map((x) => x.state).join(' ');
  assert.equal(steps({ status: 'queued' }), 'done todo todo');
  assert.equal(steps({ status: 'queued', last_error: FILLING_NOTE }), 'done now todo');
  assert.equal(steps({ status: 'queued', last_error: 'Dry run: Ready: the form can be filled and submitted.' }), 'done done todo');
  assert.equal(steps({ status: 'running' }), 'done now todo');
  assert.equal(steps({ status: 'running', submit_attempted_at: 'x' }), 'done done now');
  assert.equal(steps({ status: 'submitted' }), 'done done done');
  assert.equal(steps({ status: 'needs_human' }), 'done hold todo');
  assert.equal(steps({ status: 'needs_human', submit_attempted_at: 'x' }), 'done done hold');
  assert.equal(steps({ status: 'failed', last_error: 'The job has closed.' }), 'done fail todo');
  assert.ok(isWorking({ status: 'queued', last_error: FILLING_NOTE }) && !isWorking({ status: 'queued' }));
  assert.equal(flowNote({ status: 'queued', last_error: FILLING_NOTE }), null);
  assert.match(flowNote({ status: 'queued', last_error: 'Dry run: Ready: x' })!, /check it and send it/);

  // Every route is private unless listed, and the list names real routes only.
  const appDir = path.join(__dirname, '..', 'src', 'app');
  const found: string[] = [];
  const walk = (dir: string, url: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(dir, e.name), `${url}/${e.name}`);
      else if (e.name === 'page.tsx' || e.name === 'route.ts') found.push(url || '/');
    }
  };
  walk(appDir, '');
  assert.deepEqual(found.filter(isPublic).sort(), [
    '/', '/api/cron/ingest', '/api/cron/match', '/api/post-job', '/api/post-job/verify', '/api/resume/preview',
    '/auth/callback', '/auth/signout', '/login', '/post-job', '/privacy', '/terms',
  ]);
  // Private API routes also check for themselves; the scheduled ones ask for the secret.
  for (const r of found.filter((x) => x.startsWith('/api/'))) {
    const src = fs.readFileSync(path.join(appDir, r, 'route.ts'), 'utf8');
    const want = r.startsWith('/api/cron/') ? /authorizeCron\(request\)/ : isPublic(r) ? /rateLimit\(/ : /Not signed in/;
    assert.ok(want.test(src), `${r} has no check of its own`);
  }
  for (const p of ['/api/new-thing', '/admin', '/api/post-job/list', '/dashboard', '/loginx', '/api/resume/preview/x']) assert.equal(isPublic(p), false, p);
  for (const o of ['Other', '0 - Other', 'Other (not listed)', 'My school is not listed', 'Other University']) assert.ok(isOtherSchool(o), o);
  for (const o of ['Christian Brothers University', 'Otherton College', 'Another University']) assert.ok(!isOtherSchool(o), o);
  // Every degree in the dropdown is understood at the level it is listed under.
  for (const g of DEGREES) for (const d of g.items) { assert.equal(levelOf(d), g.level, d); assert.equal(listed(DEGREES, d), d); }
  for (const g of FIELDS) for (const d of g.items) assert.equal(listed(FIELDS, d), d);
  assert.equal(degreeIn('B.Tech., Computer Science and Engineering (AI and ML)'), 'B.Tech');
  assert.equal(degreeIn('Basket weaving'), null);
  assert.equal(listed(FIELDS, 'AI and ML'), 'Artificial Intelligence and Machine Learning');
  // A master's keeps the first degree apart; a bachelor's is the first degree.
  const pgd = { ...emptyDetails(), school: 'IIT', degree: 'M.Tech', cgpa: '8', eduEnd: '2025-05', ugSchool: 'JNTU', ugDegree: 'B.Tech', ugYear: '2022', ugScore: '75%' };
  const stage = (label: string, det: typeof pgd) => { const d = decide({ label, kind: 'text', required: true, options: [] }, { ...me, details: det, education: educationFor(det, null) }); return d.action === 'fill' ? d.value : d.action; };
  assert.deepEqual(['UG percentage', 'UG year of passing', 'PG college', 'PG CGPA'].map((x) => stage(x, pgd)), ['75%', '2022', 'IIT', '8']);
  const ugd = { ...emptyDetails(), school: 'JNTU', degree: 'B.Tech', cgpa: '7.9', eduEnd: '2024-05' };
  assert.deepEqual(['UG percentage', 'UG college', 'PG college'].map((x) => stage(x, ugd)), ['7.9', 'JNTU', 'stop']);
  // The list and the Apply popup give one job one score, wanted title included.
  const jdText = 'Requirements\nDeep learning, NLP, PyTorch, LoRA and LLM evaluation\nNice to have\nAgentic systems experience in production';
  const cvText = 'Ada\nSkills: machine learning, deep learning, NLP, PyTorch, LoRA, Python, LLMs\nEducation\nB.Tech 2025';
  for (const titles of [['AI engineer'], ['Data Analyst'], []]) for (const t of ['Applied ML / Model Engineer', 'AI Engineer', 'Python Developer']) {
    const own = candidateTitle(null, titles);
    const inList = scoreJob({ id: 'j', title: t, descriptionText: jdText, location: 'Remote', isRemote: true, companyName: 'X', postedAt: null }, cvText, own, { titles, regions: [], remoteOnly: false, minMatchScore: 80, maxJobAgeDays: 0, excludedCompanies: [] });
    if (inList) assert.equal(coverageFor(analyzeJd(jdText, t), readCandidate(cvText, own, { titles }), t, own).score, inList.score, `${titles} / ${t}`);
    if (titles[0] === 'AI engineer') assert.ok(inList, t);
  }
  // Apply to all: only open jobs on forms we fill, and never one the employer may already have.
  const ap = { status: 'needs_human', submit_attempted_at: null, needs_human_reason: null, jobs: { provider: 'lever', closed_at: null } };
  assert.equal(readyToSend(ap), true);
  for (const no of [{ submit_attempted_at: '2027-01-01' }, { status: 'submitted' }, { status: 'running' }, { jobs: { provider: 'workday', closed_at: null } }, { jobs: { provider: 'lever', closed_at: '2027-01-01' } }, { needs_human_reason: 'This employer takes applications only on its own site. Open the job and apply there.' }])
    assert.equal(readyToSend({ ...ap, ...no }), false, JSON.stringify(no));
  // The resume file name: the user's choice, else their name; never anything a form rejects.
  assert.equal(resumeFileName('Ada Lovelace'), 'Ada_Lovelace_Resume.pdf');
  assert.equal(resumeFileName('Ada Lovelace', 'Ada AI Engineer.pdf'), 'Ada_AI_Engineer.pdf');
  assert.equal(resumeFileName('Ada', '../../etc/<x>'), 'etcx.pdf');
  assert.equal(resumeFileName('', ' .pdf '), 'My_Resume.pdf');
  // An uploaded PDF goes out byte for byte; reworded text does not.
  const own = new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3]);
  const store = (bytes: Uint8Array | null) => ({ storage: { from: () => ({ download: async () => ({ data: bytes && new Blob([bytes as BlobPart]), error: null }) }) } }) as never;
  const src = { storagePath: 'u/resume.pdf', savedText: 'Ada\nSkills\nPython', built: null, fullName: 'Ada' };
  assert.deepEqual(await resumeFor(store(own), src), own);
  assert.notDeepEqual(await resumeFor(store(own), { ...src, text: 'Ada\nSkills\nPython, SQL' }), own);
  assert.ok((await resumeFor(store(null), src))!.length > 300);
  assert.equal(await resumeFor(store(null), { ...src, fullName: '\u0c09\u0c2e\u0c30\u0c4d' }), null);
  // The extension fills only the job it was opened for, on the hosts it knows.
  const uuid = '8439bfcb-a8a8-4f2c-8714-f286d91b824d';
  assert.equal(jobKey('https://job-boards.greenhouse.io/acme/jobs/6303845004/confirmation'), '6303845004');
  assert.equal(jobKey('https://job-boards.greenhouse.io/embed/job_app?for=roku&token=8484520'), '8484520');
  assert.equal(jobKey(`https://jobs.lever.co/distro/${uuid}/thanks`), uuid);
  assert.equal(jobKey('https://jobs.ashbyhq.com/acme'), null);
  for (const h of ['https://greenhouse.io.evil.com/jobs/12345', 'http://jobs.lever.co/x', 'https://notlever.co/x', 'javascript:1']) assert.equal(isFormHost(h), false, h);
  assert.equal(isFormHost('https://job-boards.eu.greenhouse.io/x/jobs/1234'), true);
  console.log('regressions ok');
}
main().catch((e) => { console.error(e); process.exit(1); });
