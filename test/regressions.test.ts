import assert from 'node:assert/strict';
import { inventoryResume } from '../src/lib/match/keywords';
import { listJobsSafe } from '../src/lib/ats/connectors';
import { educationFacts, pickDegree, pickNamed } from '../worker/education';
import { checkAnswer, isPersonal, looksReusable, questionKey } from '../src/lib/form-answers';
import { decide } from '../worker/answers';
import { jobFitsCountries } from '../src/lib/geo';
import { scoreBatch } from '../src/lib/match/pipeline';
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
  console.log('regressions ok');
}
main().catch((e) => { console.error(e); process.exit(1); });
