/**
 * Scenario test: how far can an application get on each kind of job site, and
 * how long does it take?
 *
 * Uses an invented person, never a real user's data, and never submits: the
 * submit switch is hard-coded off here, whatever APPLY_LIVE says. Sites the
 * worker supports are filled in; on the others it opens the job, presses
 * Apply and reports what stands in the way. It does not sign in, create
 * accounts, or try to get past a human check.
 *
 * A link that opens on the employer's own site but is a Greenhouse job is
 * written as "Name|https://company.com/jobs?gh_jid=123#board-name".
 *
 * Run from Actions > "Scenario test", or: npx tsx worker/scenarios.ts "Name|https://..." ...
 */

import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { applyAddress, applyOnPage, providerOf } from './form';
import type { Applicant } from './answers';
import { resumePdf } from './resume-pdf';
import { educationFor, emptyDetails } from '../src/lib/form-details';

const OUT = path.resolve(process.env.WORKER_OUT || 'worker-output/scenarios');

const RESUME = `Test Candidate
candidate@example.com | Hyderabad, India

SUMMARY
Machine learning engineer, recent graduate.

SKILLS
Python, SQL, PyTorch, scikit-learn, Pandas, Docker, NLP

PROJECTS
Plant disease classifier
- Trained an image classifier in PyTorch and served it with FastAPI

EDUCATION
B.Tech in Computer Science, Osmania University Aug 2021 - May 2025`;

const details = {
  ...emptyDetails(), school: 'Osmania University', degree: 'B.Tech', discipline: 'Computer Science',
  eduStart: '2021-08', eduEnd: '2025-05', workStatus: 'fresher' as const, noticeDays: '0', languages: 'English, Hindi',
};

const PERSON: Applicant = {
  firstName: 'Test', lastName: 'Candidate', fullName: 'Test Candidate',
  email: 'candidate@example.com', phone: '+91 90000 00000',
  city: 'Hyderabad', state: 'Telangana', country: 'India', postalCode: '500001', addressLine: '1 Example Street',
  linkedinUrl: 'https://www.linkedin.com/in/example', websiteUrl: 'https://example.com', expectedSalary: '600000',
  workCountries: [{ country: 'India', authorized: true, needsSponsorship: false }],
  answers: {}, jobCountry: 'India', citizenship: ['India'], given: {}, saved: {},
  details, education: educationFor(details, null),
};

interface Result { name: string; url: string; kind: string; seconds: number; result: string; filled: number; notes: string[] }

const HUMAN_CHECK = /just a moment|verify (you are|you're) human|security check|temporarily restricted|additional verification|are you a robot|access denied|unusual traffic|request blocked/i;
const APPLY = /^\s*(apply( now| manually| for this job| to this job| on company site)?|i'?m interested|login to apply|register to apply|start your application)\s*$/i;

/** What a visitor meets on a site the worker cannot fill. */
async function look(first: Page, url: string, shot: (p: Page, tag: string) => Promise<void>): Promise<{ result: string; notes: string[] }> {
  const notes: string[] = [];
  let page = first;
  const settle = async () => {
    await page.waitForLoadState('domcontentloaded', { timeout: 20_000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 12_000 }).catch(() => {});
  };
  const blocked = async (status: number | null) => {
    const text = `${await page.title().catch(() => '')} ${((await page.locator('body').innerText().catch(() => '')) ?? '').slice(0, 1500)}`;
    return HUMAN_CHECK.test(text) || (status !== null && [401, 403, 429].includes(status));
  };

  // Cookie boxes cover the page: refuse the optional ones.
  const cookies = async () => {
    const no = page.locator('button:visible').filter({ hasText: /^\s*(decline( all)?|reject( all)?|only necessary|necessary only)\s*$/i }).first();
    if (await no.count()) await no.click({ timeout: 3_000 }).catch(() => {});
    await page.waitForTimeout(400);
  };

  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await settle();
  await cookies();
  notes.push(`opened, HTTP ${res?.status()}, "${(await page.title()).slice(0, 80)}"`);
  await shot(page, '1-job');
  if (await blocked(res?.status() ?? null)) return { result: 'BLOCKED: the site stops automated browsers', notes };

  // A results page: open the first job in it.
  const job = page.locator('a[href*="/job-listings-"]:visible, h2 a[href*="/rc/clk"]:visible, h2 a[data-jk]:visible').first();
  if (await job.count()) {
    const popup = page.context().waitForEvent('page', { timeout: 6_000 }).catch(() => null);
    await job.click({ timeout: 5_000 }).catch(() => {});
    page = (await popup) ?? page;
    await settle();
    notes.push(`job: "${(await page.title()).slice(0, 90)}"`);
    await shot(page, '2-listing');
    if (await blocked(null)) return { result: 'BLOCKED: the site stops automated browsers', notes };
  }

  for (let step = 1; step <= 3; step++) {
    if (await page.locator('input[type="password"]:visible').count()) return { result: 'LOGIN: needs an account on this site', notes };
    const all = page.locator('a:visible, button:visible, [role="button"]:visible');
    // Workday opens a small box first; its own choice comes before the button behind it.
    const manual = all.filter({ hasText: /^\s*apply manually\s*$/i }).first();
    if (step > 1 && !(await manual.count()) && (await page.locator('input:visible:not([type="search"])').count()) >= 4) break;
    const btn = (await manual.count()) ? manual : all.filter({ hasText: APPLY }).first();
    if (!(await btn.count())) break;
    const label = (await btn.innerText()).trim();
    const popup = page.context().waitForEvent('page', { timeout: 5_000 }).catch(() => null);
    await btn.click({ timeout: 5_000 }).catch(() => {});
    page = (await popup) ?? page;
    await settle();
    await page.waitForTimeout(2_500);
    await cookies();
    notes.push(`pressed "${label}" -> ${new URL(page.url()).hostname}${new URL(page.url()).pathname.slice(0, 60)}`);
    await shot(page, `3-apply${step}`);
    if (await blocked(null)) return { result: 'BLOCKED: a human check appears on Apply', notes };
  }
  if (await page.locator('input[type="password"]:visible').count()) return { result: 'LOGIN: needs an account on this site', notes };
  if (await page.locator('iframe[src*="recaptcha"][src*="anchor"]:not([src*="size=invisible"]):visible, iframe[src*="hcaptcha"]:visible').count()) notes.push('a captcha box is on the form');
  const inputs = await page.locator('input:visible:not([type="search"]), textarea:visible, select:visible').count();
  const files = await page.locator('input[type="file"]').count();
  notes.push(`${inputs} visible fields, ${files} upload(s)`);
  const labels = (await page.locator('label:visible').allTextContents().catch(() => [])).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (labels.length) notes.push(`asks: ${[...new Set(labels)].slice(0, 25).join(' | ').slice(0, 260)}`);
  if (/sign in|log in|login|create account|register/i.test((await page.locator('body').innerText().catch(() => '')).slice(0, 4000)) && inputs < 6) return { result: 'LOGIN: asks to sign in or register first', notes };
  return { result: inputs >= 4 ? 'OPEN FORM: could be supported, not built yet' : 'UNCLEAR: see the pictures', notes };
}

async function run(browser: Browser, name: string, link: string, resumePath: string): Promise<Result> {
  const started = Date.now();
  const own = /^(https:.*[?&]gh_jid=(\d+)[^#]*)#([\w-]+)$/.exec(link);
  const url = own ? await applyAddress({ apply_url: own[1]!, provider: 'greenhouse', ats_job_id: own[2]!, board_slug: own[3]! }) : link;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  const page = await context.newPage();
  const done = (kind: string, result: string, notes: string[], filled = 0): Result =>
    ({ name, url, kind, seconds: Math.round((Date.now() - started) / 100) / 10, result, filled, notes });
  try {
    if (providerOf(url) === 'other') {
      const r = await look(page, url, async (p, tag) => { await p.screenshot({ path: path.join(OUT, `${slug}-${tag}.jpg`), type: 'jpeg', quality: 60 }).catch(() => {}); });
      return done('not supported', r.result, r.notes);
    }
    const o = await applyOnPage(page, url, PERSON, resumePath, { submit: false, screenshot: path.join(OUT, `${slug}.jpg`) });
    const filled = o.answers.filter((a) => ['fill', 'check', 'resume'].includes(a.action)).length;
    if (o.status === 'dry_run') return done('supported', o.stops.length ? 'NEEDS ANSWERS' : 'READY TO SUBMIT', [...new Set(o.stops)], filled);
    return done('supported', o.status.toUpperCase(), ['reason' in o ? o.reason : 'error' in o ? o.error : ''], filled);
  } catch (err) {
    return done('error', 'ERROR', [err instanceof Error ? err.message.split('\n')[0]!.slice(0, 200) : String(err)]);
  } finally {
    await context.close();
  }
}

async function main() {
  const jobs = [...process.argv.slice(2), ...(process.env.SCENARIOS ?? '').split('\n')]
    .map((l) => l.trim()).filter(Boolean)
    .map((l) => { const i = l.indexOf('|'); return { name: l.slice(0, i).trim(), url: l.slice(i + 1).trim() }; })
    .filter((j) => j.name && /^https:\/\//.test(j.url));
  await mkdir(OUT, { recursive: true });
  const resumePath = path.join(OUT, 'Test_Candidate_Resume.pdf');
  await writeFile(resumePath, await resumePdf(RESUME, PERSON.fullName));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
  const results: Result[] = [];
  try {
    for (const j of jobs) {
      const r = await run(browser, j.name, j.url, resumePath);
      results.push(r);
      console.log(`\n${r.name}: ${r.result} · ${r.seconds}s · ${r.filled} filled`);
      for (const n of r.notes) console.log(`    ${n}`);
    }
  } finally {
    await browser.close();
  }
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ');
    await appendFile(process.env.GITHUB_STEP_SUMMARY, ['| Job | Result | Seconds | Filled | Notes |', '|---|---|---|---|---|',
      ...results.map((r) => `| ${cell(r.name)} | ${cell(r.result)} | ${r.seconds} | ${r.filled} | ${cell(r.notes.join('; '))} |`)].join('\n') + '\n');
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
