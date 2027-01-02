/**
 * Runs the form filler against local fixture forms in a real browser.
 * `CHROME_PATH=/path/to/chrome npx tsx worker/selftest.ts`
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { CODE_REASON, applyOnPage, pickPlace } from './form';
import { emptyDetails } from '../src/lib/form-details';
import type { Applicant } from './answers';
import { questionKey } from '../src/lib/form-answers';
import { educationFacts } from '../src/lib/education';
import nodemailer from 'nodemailer';
import { digestHtml, digestSubject, sendDigest, type Digest } from './notify';

const applicant: Applicant = {
  firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace', email: 'ada@example.com', phone: '+91 90000 00000',
  city: 'Hyderabad', state: 'Telangana', country: 'India', postalCode: '500001', addressLine: '1 Main Road',
  linkedinUrl: 'https://www.linkedin.com/in/ada', websiteUrl: '', expectedSalary: '',
  workCountries: [{ country: 'India', authorized: true, needsSponsorship: false }], answers: {}, jobCountry: 'India',
};

const ASHBY_EXTRA = `
<div class="_fieldEntry"><label class="_label _required">Have you optimized models on mobile hardware?</label><div class="_yesno"><button type="button">Yes</button><button type="button">No</button><input type="checkbox" tabindex="-1"></div></div>
<fieldset class="_fieldEntry"><legend class="_label _required">Which techniques have you used?</legend>
<div><input type="checkbox" id="t1"><label for="t1">Quantization</label></div><div><input type="checkbox" id="t2"><label for="t2">None of the above</label></div></fieldset>`;

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

async function main() {
  const base = await readFile(path.join('test', 'fixtures', 'greenhouse-form.html'), 'utf8');
  const ashby = await readFile(path.join('test', 'fixtures', 'ashby-form.html'), 'utf8');
  const pages: Record<string, string> = {
    '/clean': base,
    '/with-question': base.replace('<!--WHY-->', '<div class="field"><label for="why">Why do you want to work here? *</label><textarea id="why" required></textarea></div>'),
    // Greenhouse's current markup: the input's own label says only "Attach".
    '/attach': `<div role="group" aria-labelledby="ul-r"><div id="ul-r" class="label">Resume/CV<span>*</span></div><label for="rz">Attach</label><input id="rz" type="file" style="display:none"></div>
      <div role="group" aria-labelledby="ul-c"><div id="ul-c" class="label">Cover Letter</div><label for="cl">Attach</label><input id="cl" type="file" style="display:none"></div>`,
    '/no-upload': '<label for="em">Email *</label><input id="em" type="email" required><button type="submit">Submit application</button>',
    '/dropdowns': await readFile(path.join('test', 'fixtures', 'dropdown-form.html'), 'utf8'),
    '/ashby': ashby,
    '/ashby-closed-questions': ashby.replace('<!--EXTRA-->', ASHBY_EXTRA),
    '/captcha': ashby.replace('<!--BADGE-->', '<iframe title="reCAPTCHA" src="/frame/recaptcha/anchor?size=normal" width="304" height="78"></iframe>'),
    // Lever: its own required mark, and a location that is lost unless picked.
    '/lever': `<form onsubmit="event.preventDefault(); document.body.innerHTML='Application submitted'"><label>Resume/CV \u2731 <input type="file" required></label>
      <ul><li><label><div class="application-label">Email <span class="required">\u2731</span></div><input type="email" required></label></li>
      <li><label><div class="application-label">Current location <span class="required">\u2731</span></div><input class="location-input" id="loc" type="text" required><input type="hidden" id="sel"><div id="dd"></div></label></li>
      <li><label><div class="application-label">Current company <span class="required">\u2731</span></div><input type="text" id="co"></label></li></ul><button type="submit">Submit application</button></form>
      <script>const i=document.getElementById('loc'),dd=document.getElementById('dd');i.oninput=()=>{dd.innerHTML='';const v=i.value;if(v.length>3)setTimeout(()=>{dd.innerHTML='<div class="dropdown-location">'+v+', Sindh, PAK</div><div class="dropdown-location">'+v+', Telangana, IND</div>';[...dd.children].forEach(d=>d.onclick=(e)=>{e.preventDefault();window.picked=d.textContent;i.value=d.textContent;dd.innerHTML='';});},50)};i.onblur=()=>setTimeout(()=>{if(!window.picked)i.value='';},300);</script>`,
    '/city': `<label for="em">Email *</label><input id="em" type="email" required><label for="rs">Resume *</label><input id="rs" type="file" required>
      <label for="ct">Location (City) *</label><input id="ct" role="combobox" aria-required="true"><div id="ls"></div><button type="submit">Submit application</button>
      <script>const c=document.getElementById('ct'),ls=document.getElementById('ls');c.oninput=()=>{ls.innerHTML='';if(c.value.length>3)['Hyderabad, Sindh, Pakistan','Hyderabad, Andhra Pradesh, India'].forEach(t=>{const d=document.createElement('div');d.setAttribute('role','option');d.textContent=t;d.onclick=()=>{window.city=t;c.value=t;ls.innerHTML=''};ls.append(d)})}</script>`,
    // Greenhouse, unsure a person is applying: an emailed code instead of a confirmation.
    '/code': base.replace('</body>', `<script>document.querySelector('form').addEventListener('submit',(e)=>{e.preventDefault();e.stopImmediatePropagation();const d=document.createElement('div');d.innerHTML='<label>Security code</label><input id="security-input-0">';document.body.append(d)},true)</script></body>`),
    '/login': '<form><label>Email <input type="email"></label><label>Password <input type="password"></label></form>',
  };
  const server = createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(pages[req.url ?? ''] ?? 'not found'); });
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  const url = (p: string) => `http://127.0.0.1:${port}${p}`;

  await mkdir('worker-output', { recursive: true });
  const resumePath = path.resolve('worker-output', 'selftest.pdf');
  const { resumePdf } = await import('./resume-pdf');
  await writeFile(resumePath, await resumePdf('ADA LOVELACE\nSKILLS\n- Python, Selenium, CI/CD\nEXPERIENCE\nQA Engineer, Acme 2021 - 2024\n• Built regression suites', 'Ada Lovelace'));

  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  try {
    // 1. dry run fills everything and reports no stops
    let page = await browser.newPage();
    const dry = await applyOnPage(page, url('/clean'), applicant, resumePath, { submit: false, provider: 'greenhouse' });
    const vals = await page.evaluate(() => ({
      first: (document.getElementById('first_name') as HTMLInputElement).value,
      last: (document.getElementById('last_name') as HTMLInputElement).value,
      email: (document.getElementById('email') as HTMLInputElement).value,
      li: (document.getElementById('li') as HTMLInputElement).value,
      auth: (document.getElementById('auth') as HTMLSelectElement).selectedOptions[0]?.text,
      spons: (document.querySelector('input[name=spons]:checked') as HTMLInputElement | null)?.value,
      gender: (document.getElementById('gender') as HTMLSelectElement).value,
      vet: (document.getElementById('vet') as HTMLSelectElement).selectedOptions[0]?.text,
      priv: (document.getElementById('priv') as HTMLInputElement).checked,
      files: (document.getElementById('resume') as HTMLInputElement).files?.length,
      hear: (document.getElementById('hear') as HTMLInputElement).value,
    }));
    check('dry run has no stops', dry.status === 'dry_run' && dry.stops.length === 0);
    check('names filled', vals.first === 'Ada' && vals.last === 'Lovelace');
    check('email and LinkedIn filled', vals.email === 'ada@example.com' && vals.li.includes('linkedin.com'));
    check('work authorisation answered Yes', vals.auth === 'Yes');
    check('sponsorship answered No', vals.spons === 'n');
    check('optional gender left blank', vals.gender === '');
    check('required veteran question declined', vals.vet === "I don't wish to answer");
    check('privacy box ticked', vals.priv === true);
    check('resume uploaded to hidden input', vals.files === 1);
    check('how-did-you-hear answered', vals.hear === 'Company website');
    await page.close();

    // 2. live submit succeeds and detects confirmation
    page = await browser.newPage();
    const live = await applyOnPage(page, url('/clean'), applicant, resumePath, { submit: true, provider: 'greenhouse' });
    check('submits and sees confirmation', live.status === 'submitted');
    await page.close();

    // 3. a required open question stops before submitting
    page = await browser.newPage();
    const held = await applyOnPage(page, url('/with-question'), applicant, resumePath, { submit: true, provider: 'greenhouse' });
    check('unanswerable required question holds the application', held.status === 'needs_human' && /Why do you want/.test(held.status === 'needs_human' ? held.reason : ''));
    const stillThere = await page.locator('#application-form').count();
    check('held form was not submitted', stillThere === 1);
    await page.close();

    // 4. login walls hand back to the user
    page = await browser.newPage();
    const login = await applyOnPage(page, url('/login'), applicant, resumePath, { submit: true, provider: 'lever' });
    check('login wall needs the user', login.status === 'needs_human');
    await page.close();

    // 4b. Ashby layout: button pairs, CSS-drawn required marks, an autofill
    // uploader, and the invisible reCAPTCHA badge that is not a challenge.
    page = await browser.newPage();
    const ash = await applyOnPage(page, url('/ashby'), applicant, resumePath, { submit: true, provider: 'ashby' });
    check('invisible badge does not stop the form', ash.status === 'submitted');
    await page.close();
    page = await browser.newPage();
    const dryAsh = await applyOnPage(page, url('/ashby'), applicant, resumePath, { submit: false, provider: 'ashby' });
    const got = await page.evaluate(() => ({
      visa: document.querySelector('.visa button.on')?.textContent,
      real: (document.getElementById('real') as HTMLInputElement).files?.length,
      auto: (document.getElementById('auto') as HTMLInputElement).files?.length,
    }));
    check('visa question answered with the No button', dryAsh.status === 'dry_run' && got.visa === 'No');
    check('resume goes to the real upload, not autofill', got.real === 1 && got.auto === 0);
    await page.close();
    page = await browser.newPage();
    const ashQ = await applyOnPage(page, url('/ashby-closed-questions'), applicant, resumePath, { submit: true, provider: 'ashby' });
    const why = ashQ.status === 'needs_human' ? ashQ.reason : '';
    check('required button and checkbox questions hold the application', /optimized models/.test(why) && /Which techniques/.test(why));
    await page.close();
    page = await browser.newPage();
    const cap = await applyOnPage(page, url('/captcha'), applicant, resumePath, { submit: true, provider: 'ashby' });
    check('a visible check still goes to the user', cap.status === 'needs_human' && /verification/.test(cap.reason));
    await page.close();

    page = await browser.newPage();
    await applyOnPage(page, url('/attach'), applicant, resumePath, { submit: false, provider: 'greenhouse' });
    const up = await page.evaluate(() => ['rz', 'cl'].map((i) => (document.getElementById(i) as HTMLInputElement).files?.length));
    check('resume attached under an "Attach" label, cover letter left empty', up[0] === 1 && up[1] === 0);
    await page.close();
    page = await browser.newPage();
    const noUp = await applyOnPage(page, url('/no-upload'), applicant, resumePath, { submit: true, provider: 'greenhouse' });
    check('never submits without a resume attached', noUp.status === 'needs_human');
    await page.close();

    // 4c. Dropdowns drawn by the page: schools load as you type, long lists scroll.
    const student: Applicant = { ...applicant, education: educationFacts([
      { degree: 'Intermediate', school: 'Narayana Junior College', start: '2018', end: '2020' },
      { degree: 'B.Tech in Computer Science', school: 'Osmania University, Hyderabad', start: '2020', end: 'May 2024' },
    ]) };
    page = await browser.newPage();
    const asks = await applyOnPage(page, url('/dropdowns'), student, resumePath, { submit: true, provider: 'greenhouse' });
    const qs = asks.status === 'needs_human' ? asks.questions ?? [] : [];
    check('unknown dropdown and checkbox questions are asked with their choices', qs.length === 2
      && qs[0]!.kind === 'choice' && qs[0]!.options.length === 5 && qs[1]!.kind === 'multi' && qs[1]!.options.includes('Docker'));
    await page.close();
    page = await browser.newPage();
    const replied: Applicant = { ...student, given: { [questionKey('Which tools have you used?')]: 'Docker\nKubernetes' }, saved: { [questionKey('What is your notice period?')]: '30 days' } };
    const done = await applyOnPage(page, url('/dropdowns'), replied, resumePath, { submit: true, provider: 'greenhouse' });
    const picked = await page.evaluate(() => (window as unknown as { result: Record<string, unknown> }).result);
    check('submits once the user has answered', done.status === 'submitted');
    check('school found by typing', picked?.school === 'Osmania University');
    check('degree, field of study and dates chosen from the lists', picked?.degree === "Bachelor's Degree" && picked?.disc === 'Computer Science' && picked?.month === 'May' && picked?.year === '2024');
    check('user answers used in dropdown and checkboxes', picked?.notice === '30 days' && JSON.stringify(picked?.tools) === '[true,true,false]');
    if (failed) console.log(JSON.stringify({ qs, done, picked }));
    await page.close();

    // A college the list does not have: Other, and its name in the box that appears.
    page = await browser.newPage();
    const unlisted: Applicant = { ...replied, education: educationFacts([{ degree: 'B.Tech in Computer Science', school: 'Sreyas Institute of Engineering and Technology, Hyderabad', end: '2025' }]) };
    const oth = await applyOnPage(page, url('/dropdowns'), unlisted, resumePath, { submit: false, provider: 'greenhouse' });
    const ov = await page.evaluate(() => ({ v: document.querySelector('[data-src=school] .v')?.textContent, name: (document.getElementById('sname') as HTMLInputElement | null)?.value }));
    check('a college that is not in the list becomes Other, with its name typed in', ov.v === 'Other' && ov.name === unlisted.education!.school
      && oth.answers.some((x) => x.label === 'School' && x.value === `Other (${unlisted.education!.school})`));
    await page.close();

    // Lever: location comes from its list, in the right country
    page = await browser.newPage();
    const fresher: Applicant = { ...student, city: 'Hyderabad', state: 'Telangana', country: 'India', details: { ...emptyDetails(), workStatus: 'fresher' } };
    const lev = await applyOnPage(page, url('/lever'), fresher, resumePath, { submit: false, provider: 'lever' });
    const lv = await page.evaluate(() => ({ loc: (document.getElementById('loc') as HTMLInputElement).value, co: (document.getElementById('co') as HTMLInputElement).value }));
    check('Lever location picked from its list, in the right state', lv.loc === 'Hyderabad, Telangana, IND');
    check('Lever required mark does not hide a known answer', /fresher/i.test(lv.co) && lev.status === 'dry_run' && !lev.stops.length);
    await page.close();
    page = await browser.newPage();
    const lost = await applyOnPage(page, url('/lever'), { ...fresher, state: 'Punjab', country: 'Canada' }, resumePath, { submit: true, provider: 'lever' });
    check('a location that cannot be matched is asked, not sent blank', lost.status === 'needs_human' && /location/i.test(lost.reason));
    await page.close();
    check('same-named cities are told apart', pickPlace(['Hyderabad, Sindh, PAK', 'Hyderābād, Telangāna, IND'], 'Hyderabad, Telangana, India') === 1
      && pickPlace(['Hyderabad, Sindh, PAK'], 'Hyderabad, Telangana, India') === -1 && pickPlace(['Pune, Maharashtra, IND'], 'Pune, India') === 0);

    // A typed city list whose first entry is the wrong country
    page = await browser.newPage();
    await applyOnPage(page, url('/city'), fresher, resumePath, { submit: false, provider: 'greenhouse' });
    check('city list: right country chosen over the first entry', (await page.evaluate(() => (window as unknown as { city?: string }).city)) === 'Hyderabad, Andhra Pradesh, India');
    await page.close();

    page = await browser.newPage();
    const code = await applyOnPage(page, url('/code'), applicant, resumePath, { submit: true, provider: 'greenhouse' });
    check('an emailed security code is named, not taken for sent', code.status === 'needs_human' && code.reason === CODE_REASON);
    await page.close();

    // 5. unsupported hosts are never attempted
    page = await browser.newPage();
    const other = await applyOnPage(page, 'https://example.myworkdayjobs.com/job/1', applicant, resumePath, { submit: true });
    check('unsupported ATS is handed back', other.status === 'needs_human');
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  // 6. summary email renders and sends (to an in-memory transport)
  const digest: Digest = {
    to: 'ada@example.com', name: 'Ada Lovelace',
    items: [
      { status: 'submitted', title: 'Senior QA Automation Engineer', company: 'Linear', location: 'Remote', url: 'https://jobs.ashbyhq.com/linear/1', score: 91, resumeNote: 'reworded by groq' },
      { status: 'submitted', title: 'SDET, Platform', company: 'Stripe', location: 'Bengaluru, India', url: 'https://boards.greenhouse.io/stripe/jobs/1', score: 86, resumeNote: 'sent as written' },
      { status: 'needs_human', title: 'Test Automation Lead', company: 'Razorpay', location: 'Bengaluru', url: 'https://jobs.lever.co/razorpay/1', score: 82, reason: 'No honest answer on file for "Notice period in days"' },
    ],
  };
  const html = digestHtml(digest, 'https://shortlizai.example.com');
  await writeFile(path.join('worker-output', 'email-preview.html'), html);
  check('email subject counts both groups', digestSubject(digest) === 'Shortliz applied to 2 jobs for you, 1 needs you');
  check('email lists every job and the hold reason', ['Linear', 'Stripe', 'Razorpay', 'Notice period'].every((w) => html.includes(w)));
  check('email escapes job text', !digestHtml({ ...digest, items: [{ ...digest.items[0]!, title: '<script>x</script>' }] }, '').includes('<script>x'));
  const sent = await sendDigest(nodemailer.createTransport({ jsonTransport: true }), digest, 'https://shortlizai.example.com');
  check('email is handed to the mail transport', sent === true);

  if (failed) { console.error(`${failed} worker check(s) failed`); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
