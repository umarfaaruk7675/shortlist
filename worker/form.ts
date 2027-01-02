/**
 * Fill and submit one employer application form in a real browser.
 *
 * Works on the hosted forms of Greenhouse, Lever and Ashby, which is where
 * every job in the catalogue comes from. Fields are found by their visible
 * labels, answered by worker/answers.ts, and the form is only submitted when
 * every required question has an honest answer. A login wall, a visible
 * "I'm not a robot" check, or an unanswerable question hands the application
 * back to the user instead.
 */

import type { Page } from 'playwright';
import { isPersonal, looksReusable, questionKey, type PendingQuestion, type QuestionKind } from '../src/lib/form-answers';
import { OTHER_SCHOOL_BOX, decide, isOtherSchool, pickOption, type Applicant, type Decision, type FieldInfo, type FieldKind } from './answers';
import { pickNamed } from '../src/lib/education';

export type Provider = 'greenhouse' | 'lever' | 'ashby' | 'other';

export type Outcome =
  | { status: 'submitted'; ref: string; answers: Answer[] }
  | { status: 'needs_human'; reason: string; answers: Answer[]; questions?: PendingQuestion[] }
  | { status: 'failed'; error: string; retry: boolean; answers: Answer[] }
  | { status: 'dry_run'; answers: Answer[]; stops: string[]; questions?: PendingQuestion[] }
  | { status: 'cancelled'; reason: string; answers: Answer[] };

export interface Answer { label: string; action: Decision['action']; value?: string; why: string }

export interface RawField extends FieldInfo { id: string }

export function providerOf(url: string): Provider {
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  if (/greenhouse\.io$/.test(host)) return 'greenhouse';
  if (/lever\.co$/.test(host)) return 'lever';
  if (/ashbyhq\.com$/.test(host)) return 'ashby';
  return 'other';
}

/** The URL that shows the form itself, not just the job description. */
export function formUrl(url: string, provider: Provider): string {
  const u = new URL(url);
  if (provider === 'lever' && !/\/apply\/?$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, '/apply');
  if (provider === 'ashby' && !/\/application\/?$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, '/application');
  return u.toString();
}

/**
 * Where to fill a job in. Many employers show their Greenhouse jobs on their
 * own careers page (company.com/jobs?gh_jid=123). The form there is
 * Greenhouse's, in a frame; this is the address of that same form.
 */
export async function applyAddress(job: { apply_url: string; provider?: string | null; ats_job_id?: string | null; board_slug?: string | null }): Promise<string> {
  if (job.provider !== 'greenhouse' || providerOf(job.apply_url) !== 'other') return job.apply_url;
  if (!/^\d+$/.test(job.ats_job_id ?? '') || !/^[\w-]+$/.test(job.board_slug ?? '')) return job.apply_url;
  for (const host of ['job-boards.greenhouse.io', 'job-boards.eu.greenhouse.io']) {
    const url = `https://${host}/embed/job_app?for=${job.board_slug}&token=${job.ats_job_id}`;
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (res?.status === 200) return url;
  }
  return job.apply_url;
}

/** Runs in the page: tag every answerable control and describe it. */
export function collectFields(): RawField[] {
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').replace(/\s*[*\u2731\uff0a]\s*$/, '').trim();
  const textOf = (el: Element | null) => clean(el?.textContent);
  // The required mark is often drawn by CSS, so it is not in the text.
  const marked = (el: Element | null) =>
    !!el && (/[*\u2731\uff0a]/.test(el.textContent ?? '') || /required/i.test(el.getAttribute('class') ?? '') ||
      ['::after', '::before'].some((p) => getComputedStyle(el, p).content.includes('*')));
  /** The question above a group of options: its text, and whether it is marked required. */
  function questionFor(start: HTMLElement, own: Element[]): { text: string; star: boolean } {
    const legend = start.closest('fieldset')?.querySelector('legend');
    if (legend && textOf(legend)) return { text: textOf(legend), star: marked(legend) };
    let p: HTMLElement | null = start.parentElement;
    for (let i = 0; i < 6 && p; i++, p = p.parentElement) {
      const cand = Array.from(p.querySelectorAll('legend, [class*="label" i], [class*="question" i], label'))
        .find((c) => textOf(c) && !own.some((o) => c.contains(o) || (o.id && c.getAttribute('for') === o.id)));
      if (cand) return { text: textOf(cand), star: marked(cand) };
    }
    return { text: '', star: false };
  }

  function labelFor(el: HTMLElement): { text: string; star: boolean } {
    const raw: string[] = [];
    let mark = false;
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) { raw.push(l.textContent ?? ''); mark = marked(l); }
    }
    const wrap = el.closest('label');
    if (wrap && !raw.length) raw.push(wrap.textContent ?? '');
    const by = el.getAttribute('aria-labelledby');
    if (by && !raw.length) raw.push(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
    if (!raw.length && el.getAttribute('aria-label')) raw.push(el.getAttribute('aria-label')!);
    const fs = el.closest('fieldset');
    if (!raw.length && fs) raw.push(fs.querySelector('legend')?.textContent ?? '');
    if (!raw.length) {
      let p: HTMLElement | null = el.parentElement;
      for (let i = 0; i < 4 && p && !raw.length; i++, p = p.parentElement) {
        const cand = p.querySelector('label, legend, [class*="label" i], [class*="question" i]');
        if (cand && !cand.contains(el)) { raw.push(cand.textContent ?? ''); mark = marked(cand); }
      }
    }
    if (!raw.length && (el as HTMLInputElement).placeholder) raw.push((el as HTMLInputElement).placeholder);
    const joined = raw.join(' ');
    return { text: clean(joined), star: mark || /[*\u2731\uff0a]/.test(joined) };
  }

  const out: RawField[] = [];
  let n = 0;
  const seenRadio = new Set<string>();

  // Yes / No drawn as two buttons (Ashby). Answered by clicking one of them.
  const buttonGroups = new Set<Element>();
  for (const yes of Array.from(document.querySelectorAll<HTMLElement>('button'))) {
    const box = yes.parentElement;
    if (!box || buttonGroups.has(box) || !/^yes$/i.test(textOf(yes)) || !yes.getClientRects().length) continue;
    const pair = Array.from(box.querySelectorAll<HTMLElement>(':scope > button'));
    if (pair.length !== 2 || !pair.some((b) => /^no$/i.test(textOf(b)))) continue;
    buttonGroups.add(box);
    const id = `sl${n++}`;
    pair.forEach((b, i) => { b.setAttribute('data-sl', id); b.setAttribute('data-sl-opt', String(i)); });
    const q = questionFor(box, pair);
    const inner = box.querySelector<HTMLInputElement>('input');
    out.push({ id, label: q.text, kind: 'buttons', required: q.star || !!inner?.required || inner?.getAttribute('aria-required') === 'true', options: pair.map((b) => textOf(b)) });
  }

  const seenChecks = new Set<Element>();
  const controls = Array.from(document.querySelectorAll<HTMLElement>('input, textarea, select'));

  for (const el of controls) {
    const input = el as HTMLInputElement;
    const type = (input.type || el.tagName).toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image', 'search'].includes(type)) continue;
    const visible = !!(el.offsetParent || el.getClientRects().length);
    if (!visible && type !== 'file') continue;
    if (input.closest('[aria-hidden="true"]') && type !== 'file') continue;

    if ([...buttonGroups].some((g) => g.contains(el))) continue;
    // "Autofill from resume" only prefills the form; it is not the upload the
    // employer receives.
    if (type === 'file') {
      let p: HTMLElement | null = el.parentElement;
      let helper = false;
      for (let i = 0; i < 3 && p && !helper; i++, p = p.parentElement) {
        const t = p.textContent ?? '';
        if (t.length > 250) break;
        helper = /autofill|auto-fill/i.test(t);
      }
      if (helper) continue;
    }

    const required = input.required || el.getAttribute('aria-required') === 'true';

    // Several checkboxes under one question are one answer, not many.
    if (type === 'checkbox') {
      const box = el.closest('fieldset');
      const group = box ? Array.from(box.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) : [];
      if (box && group.length > 1) {
        if (seenChecks.has(box)) continue;
        seenChecks.add(box);
        const id = `sl${n++}`;
        const options = group.map((r, i) => {
          r.setAttribute('data-sl', id);
          r.setAttribute('data-sl-opt', String(i));
          return labelFor(r).text;
        });
        const q = questionFor(input, group);
        out.push({ id, label: q.text, kind: 'multi', required: required || q.star, options });
        continue;
      }
    }

    if (type === 'radio') {
      const name = input.name || `radio-${n}`;
      if (seenRadio.has(name)) continue;
      seenRadio.add(name);
      const group = Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(name)}"]`));
      const id = `sl${n++}`;
      const options = group.map((r, i) => {
        r.setAttribute('data-sl', id);
        r.setAttribute('data-sl-opt', String(i));
        return labelFor(r).text;
      });
      const q = questionFor(input, group);
      out.push({ id, label: q.text, kind: 'radio', required: required || q.star || group.some((r) => r.required), options });
      continue;
    }

    const id = `sl${n++}`;
    el.setAttribute('data-sl', id);
    let { text, star } = labelFor(el);
    // Greenhouse labels the input itself "Attach"; what the upload is for is
    // the name of the group around it ("Resume/CV").
    if (type === 'file' && /^(attach|upload|choose|browse|select|add)?\s*(a |your )?(file|document)?s?$/i.test(text)) {
      const box = el.closest('[role="group"], fieldset');
      const by = box?.getAttribute('aria-labelledby')?.split(/\s+/).map((x) => document.getElementById(x)).find(Boolean) ?? box?.querySelector('legend, [class*="label" i]') ?? null;
      const name = textOf(by) || clean(box?.getAttribute('aria-label'));
      if (name) { text = name; star = marked(by) || /[*\u2731\uff0a]/.test(by?.textContent ?? '') || box?.getAttribute('aria-required') === 'true'; }
    }
    let kind: FieldKind =
      el.tagName === 'SELECT' ? 'select'
      : el.tagName === 'TEXTAREA' ? 'textarea'
      : type === 'checkbox' ? 'checkbox'
      : type === 'file' ? 'file'
      : el.getAttribute('role') === 'combobox' ? 'combobox'
      : (['email', 'tel', 'url', 'number'].includes(type) ? type : 'text') as FieldKind;
    const options = el.tagName === 'SELECT'
      ? Array.from((el as HTMLSelectElement).options).filter((o) => o.value && !/^(select|choose|please)/i.test(o.text.trim())).map((o) => o.text.trim())
      : [];
    if (kind === 'combobox' && !text) kind = 'text';
    out.push({ id, label: text, kind, required: required || star, options });
  }
  return out;
}

const CAPTCHA_FRAMES = 'iframe[src*="recaptcha"][src*="anchor"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare"], iframe[title*="challenge" i]';

/** A check someone has to click. Invisible scoring badges are not a challenge and are ignored. */
async function visibleChallenge(page: Page): Promise<boolean> {
  for (const f of await page.locator(CAPTCHA_FRAMES).all()) {
    // The corner badge of invisible reCAPTCHA is 256 x 60 px, so size alone
    // mistook it for a puzzle and stopped at most real forms.
    if (/[?&]size=invisible\b/.test((await f.getAttribute('src').catch(() => '')) ?? '')) continue;
    // The puzzle frame is loaded in advance, hidden and far off the page.
    if (!(await f.isVisible().catch(() => false))) continue;
    const box = await f.boundingBox().catch(() => null);
    if (box && box.x + box.width > 0 && box.y + box.height > 0 && box.width > 60 && box.height > 40) return true;
  }
  return false;
}

export const LIST_OPTIONS = '[role="option"]:visible, [class*="select__option"]:visible';
export const MAX_OPTIONS = 60;

export const plain = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The choices showing in the open dropdown, top to bottom. */
async function openOptions(page: Page): Promise<string[]> {
  return (await page.locator(LIST_OPTIONS).allTextContents().catch(() => [])).map(plain).filter(Boolean);
}

/**
 * Open a dropdown that is drawn by the page and read its choices. Lists that
 * are long, or only load as you type (schools), come back empty: those are
 * searched instead.
 */
async function readCombobox(page: Page, id: string): Promise<string[]> {
  const el = page.locator(`[data-sl="${id}"]`).first();
  try {
    await el.scrollIntoViewIfNeeded({ timeout: 2_000 });
    await el.click({ timeout: 2_000 });
    let opts: string[] = [];
    for (let i = 0; i < 4 && !opts.length; i++) { await page.waitForTimeout(250); opts = await openOptions(page); }
    await page.keyboard.press('Escape');
    return opts.length > MAX_OPTIONS ? [] : [...new Set(opts)];
  } catch {
    await page.keyboard.press('Escape').catch(() => {});
    return [];
  }
}

export const SCHOOL = /\b(school|university|college|institution)\b/i;

/** Which entry of an open list is the answer, or -1 when none is. */
export function matchInList(opts: string[], label: string, value: string, place: string): number {
  const isSchool = SCHOOL.test(label);
  // Same-named cities: go by state and country, never by the first in the list.
  const isPlace = /\b(city|location|town)\b/i.test(label) && !isSchool && !!place && fold(place).startsWith(fold(value).split(',')[0]!.trim());
  if (isPlace && opts.some((o) => o.includes(','))) return pickPlace(opts, place);
  const exact = opts.findIndex((o) => o.toLowerCase() === value.toLowerCase());
  if (exact >= 0) return exact;
  const near = isSchool ? pickNamed(opts, value) : pickOption(opts, value);
  return near ? opts.indexOf(near) : -1;
}

/** What to type to find the entry for a school the list does not have. */
export const OTHER_TERMS = ['Other', 'not listed'];

/**
 * Runs in the page, after "Other" was chosen for the school: tags the empty box
 * that asks for its name, if there is one. A box that only now appeared may say
 * no more than "Please specify".
 */
export function findOtherBox(pattern: string): boolean {
  const named = new RegExp(pattern, 'i');
  for (const el of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type]), input[type="text"], textarea'))) {
    if (el.value || !el.getClientRects().length || el.getAttribute('role') === 'combobox' || el.closest('[aria-hidden="true"]')) continue;
    const label = (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.closest('label')?.textContent
      || (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim() || el.getAttribute('aria-label') || '';
    const text = `${label} ${el.placeholder}`.replace(/\s+/g, ' ').trim();
    const fresh = !el.hasAttribute('data-sl');
    if (!named.test(text) && !(fresh && /^(if )?(other|please specify|specify|(school|university|college|institution)( name)?)\b/i.test(text))) continue;
    el.setAttribute('data-sl', 'sl-other');
    return true;
  }
  return false;
}
export const OTHER_BOX = OTHER_SCHOOL_BOX.source;

/** Whether this field was answered "Other" for a school, given what filling it returned. */
export const choseOther = (f: RawField, d: Decision, got: unknown) =>
  SCHOOL.test(f.label) && f.kind !== 'file' && ((typeof got === 'string' && isOtherSchool(got)) || (f.options.length > 0 && d.action === 'fill' && isOtherSchool(d.value)));

/**
 * What to type to find an answer in a long list: the whole of it, then its
 * first words. "Osmania University, Hyderabad" finds nothing where "Osmania" does.
 */
export function searchTerms(value: string): string[] {
  const words = value.split(/[\s,]+/).filter((w) => w.length > 2);
  return [...new Set([value, value.split(',')[0]!.trim(), words.slice(0, 2).join(' '), words[0] ?? ''])].filter(Boolean);
}

/**
 * Pick one entry in such a dropdown: open it, type to narrow it, then click the
 * entry (Playwright scrolls the list to it). Throws when nothing fits, so an
 * unanswered field is never mistaken for a filled one.
 */
async function chooseFromList(page: Page, f: RawField, value: string, place: string): Promise<string | void> {
  const el = page.locator(`[data-sl="${f.id}"]`).first();
  const isSchool = SCHOOL.test(f.label);
  const match = (opts: string[]) => matchInList(opts, f.label, value, place);
  const clickAt = async (i: number) => {
    await page.locator(LIST_OPTIONS).filter({ hasText: /\S/ }).nth(i).click({ timeout: 5_000 });
    await page.waitForTimeout(150);
  };
  await el.scrollIntoViewIfNeeded();
  await el.click();
  await page.waitForTimeout(300);
  let at = match(await openOptions(page));
  if (at >= 0) return clickAt(at);

  for (const q of searchTerms(value)) {
    await el.fill(q);
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(400);
      at = match(await openOptions(page));
      if (at >= 0) return clickAt(at);
    }
  }
  // Schools the list does not have: most offer "Other".
  if (isSchool) {
    for (const q of OTHER_TERMS) {
      await el.fill(q);
      for (let i = 0; i < 4; i++) {
        await page.waitForTimeout(400);
        const opts = await openOptions(page);
        const other = opts.findIndex(isOtherSchool);
        if (other >= 0) { await clickAt(other); return opts[other]; }
      }
    }
  }
  await el.fill('').catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  throw new Error('no matching entry in the list');
}

/** What goes in each field. The worker and the browser extension both use this, so they answer alike. */
export function planFields(fields: RawField[], applicant: Applicant): { f: RawField; d: Decision }[] {
  const decisions = fields.map((f) => ({ f, d: decide(f, applicant) }));
  // The first resume upload wins; later file inputs labelled resume are skipped.
  // A required one counts before an optional one.
  let resumeDone = false;
  for (const x of [...decisions].sort((a, b) => Number(b.f.required) - Number(a.f.required))) {
    if (x.d.action === 'resume') {
      if (resumeDone) x.d = { action: 'skip', why: 'second resume field' };
      resumeDone = true;
    }
  }
  if (!resumeDone) decisions.push({ f: { id: '', label: 'Resume', kind: 'file', required: true, options: [] }, d: { action: 'stop', why: 'Could not find where to attach your resume on this form' } });
  return decisions;
}

const QUESTION_KIND: Partial<Record<FieldKind, QuestionKind>> = {
  textarea: 'textarea', number: 'number', select: 'choice', radio: 'choice', buttons: 'choice', combobox: 'choice', multi: 'multi', checkbox: 'check',
};

/** What to ask the user about a field the form requires and we could not answer. */
function toQuestion(f: RawField): PendingQuestion | null {
  const key = questionKey(f.label);
  if (!key || f.kind === 'file') return null;
  const kind = QUESTION_KIND[f.kind] ?? 'text';
  // A choice with no readable list is typed, then searched for on the form.
  const k: QuestionKind = kind === 'choice' && !f.options.length ? 'text' : kind;
  return { key, label: f.label.slice(0, 600), kind: k, options: f.options.slice(0, MAX_OPTIONS), personal: isPersonal(f.label), reuse: looksReusable(f.label, k) };
}

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Which suggestion is the applicant's own city. Many cities share a name
 * (Hyderabad is in Telangana and in Sindh), so the state has to match, or
 * failing that the country, which some lists shorten to three letters.
 */
export function pickPlace(options: string[], place: string): number {
  const parts = place.split(',').map((x) => fold(x).trim()).filter(Boolean);
  const [city, ...rest] = parts;
  if (!city) return -1;
  const rows = options.map((o) => fold(o).split(',').map((x) => x.trim()));
  const inCity = (r: string[]) => r[0] === city || r[0]!.startsWith(`${city} `);
  const country = rest[rest.length - 1];
  const sameCountry = (r: string[]) => !!country && (r[r.length - 1] === country || (r[r.length - 1]!.length === 3 && country.startsWith(r[r.length - 1]!)));
  const state = rest.length > 1 ? rest[0]! : null;
  const exact = rows.findIndex((r) => inCity(r) && !!state && r.slice(1).includes(state));
  return exact >= 0 ? exact : rows.findIndex((r) => inCity(r) && sameCountry(r));
}

/** Lever keeps a location only when it is chosen from the suggestions. */
async function chooseLocation(page: Page, id: string, place: string) {
  const el = page.locator(`[data-sl="${id}"]`).first();
  await el.scrollIntoViewIfNeeded();
  await el.click();
  await el.fill('');
  await el.pressSequentially(place.split(',')[0]!.trim(), { delay: 40 });
  const list = page.locator('.dropdown-location:visible');
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(400);
    const at = pickPlace((await list.allTextContents()).map(plain), place);
    if (at >= 0) { await list.nth(at).click({ timeout: 3_000 }); await page.waitForTimeout(150); return; }
  }
  throw new Error('no matching place in the list');
}

/** Returns what was chosen when that is not the answer itself: "Other" for a school. */
async function fill(page: Page, f: RawField, d: Decision, resumePath: string, place: string): Promise<unknown> {
  const el = page.locator(`[data-sl="${f.id}"]`);
  if (d.action === 'resume') return el.first().setInputFiles(resumePath);
  if (d.action === 'check') return el.first().check({ force: true });
  if (d.action !== 'fill') return;
  switch (f.kind) {
    case 'select':
      return el.first().selectOption({ label: d.value });
    case 'radio': {
      const i = f.options.indexOf(d.value);
      return page.locator(`[data-sl="${f.id}"][data-sl-opt="${i}"]`).check({ force: true });
    }
    case 'buttons':
      return page.locator(`[data-sl="${f.id}"][data-sl-opt="${f.options.indexOf(d.value)}"]`).click();
    case 'multi':
      for (const v of d.value.split('\n')) {
        await page.locator(`[data-sl="${f.id}"][data-sl-opt="${f.options.indexOf(v)}"]`).check({ force: true });
      }
      return;
    case 'combobox':
      return chooseFromList(page, f, d.value, place);
    default:
      if (await el.first().evaluate((n) => n.classList.contains('location-input')).catch(() => false)) return chooseLocation(page, f.id, place || d.value);
      return el.first().fill(d.value);
  }
}

export const SUCCESS = /(thank(s| you)[^.]{0,40}(appl|interest|submitt)|application (has been |was )?(submitted|received)|we('ve| have) received your application|successfully submitted)/i;
export const countSuccess = (text: string) => (text.match(new RegExp(SUCCESS.source, SUCCESS.flags.includes('g') ? SUCCESS.flags : SUCCESS.flags + 'g')) ?? []).length;

/** Greenhouse emails a code instead of showing a puzzle when it is unsure a person is applying. */
const CODE_BOX = 'input[id*="security-input"], input[name*="security_code" i], input[id*="security_code" i]';
export const CODE_REASON = 'The employer emailed you a security code to confirm you are a person. Nothing was sent yet: finish this one in your own browser.';

export async function applyOnPage(
  page: Page,
  applyUrl: string,
  applicant: Applicant,
  resumePath: string,
  opts: {
    submit: boolean; screenshot?: string; provider?: Provider;
    /**
     * Runs right before the submit click: 'go' to submit, 'cancel' when the
     * user no longer wants it, 'retry' when that could not be checked.
     */
    beforeSubmit?: () => Promise<'go' | 'cancel' | 'retry'>;
  }
): Promise<Outcome> {
  const provider = opts.provider ?? providerOf(applyUrl);
  if (provider === 'other') {
    return { status: 'needs_human', reason: 'This employer uses a form Shortliz cannot fill yet. Apply from the job card.', answers: [] };
  }

  try {
    await page.goto(opts.provider ? applyUrl : formUrl(applyUrl, provider), { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  } catch (err) {
    return { status: 'failed', error: `Could not open the form: ${err instanceof Error ? err.message : err}`, retry: true, answers: [] };
  }

  const body = (await page.textContent('body').catch(() => '')) ?? '';
  if (/(no longer (accepting|available)|position (has been )?(filled|closed)|job (is )?not found|page not found)/i.test(body)) {
    return { status: 'failed', error: 'The job has closed.', retry: false, answers: [] };
  }

  // Greenhouse sometimes shows the description first with an Apply button.
  if (provider === 'greenhouse' && !(await page.locator('input[type="email"], input[name*="email" i]').count())) {
    await page.getByRole('button', { name: /apply/i }).first().click({ timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(1_000);
  }

  if (await page.locator('input[type="password"]:visible').count()) {
    return { status: 'needs_human', reason: 'The employer asks you to sign in to an account before applying.', answers: [] };
  }
  if (await visibleChallenge(page)) {
    return { status: 'needs_human', reason: 'The form shows a human-verification check.', answers: [] };
  }

  // tsx/esbuild wraps nested functions in a __name() helper that does not
  // exist inside the page; give the page a no-op one before running ours.
  await page.evaluate('window.__name = window.__name || ((f) => f)');
  const fields = (await page.evaluate(collectFields)).filter((f) => f.label || f.kind === 'file');
  if (!fields.length) return { status: 'failed', error: 'No form fields found on the page.', retry: true, answers: [] };

  for (const f of fields) if (f.kind === 'combobox') f.options = await readCombobox(page, f.id);

  const decisions = planFields(fields, applicant);
  const asked = new Map<string, PendingQuestion>();
  const ask = (f: RawField) => { const q = toQuestion(f); if (q) asked.set(q.key, q); };

  const answers: Answer[] = decisions.map(({ f, d }) => ({ label: f.label || f.kind, action: d.action, value: 'value' in d ? d.value : undefined, why: d.why }));
  const stops = decisions.filter((x) => x.d.action === 'stop').map((x) => x.d.why);
  for (const x of decisions) if (x.d.action === 'stop') ask(x.f);

  // Resume first: Lever and Greenhouse parse it and prefill fields, which our
  // own answers then overwrite.
  const place = [applicant.city, applicant.state, applicant.country].filter(Boolean).join(', ');
  const ordered = [...decisions].sort((a, b) => Number(b.d.action === 'resume') - Number(a.d.action === 'resume'));
  for (const { f, d } of ordered) {
    if (!f.id || d.action === 'skip' || d.action === 'stop') continue;
    try {
      const got = await fill(page, f, d, resumePath, place);
      if (choseOther(f, d, got)) {
        const school = applicant.education?.school ?? '';
        const a = answers[decisions.findIndex((x) => x.f === f)];
        if (a) a.value = `Other (${school})`;
        await page.waitForTimeout(400);
        if (school && await page.evaluate(findOtherBox, OTHER_BOX)) await page.locator('[data-sl="sl-other"]').fill(school);
      }
      if (d.action === 'resume') await page.waitForTimeout(2_500);
    } catch {
      if (f.required) { stops.push(`Could not fill "${f.label}"`); ask(f); }
      // Public log: the field label only, never the value or the browser's message.
      console.warn(`fill failed for "${f.label.slice(0, 70)}"`);
    }
  }

  // Some boxes empty themselves after typing. Read every required one back, so
  // a blank is asked about instead of being sent.
  for (const { f, d } of decisions) {
    if (!f.id || !f.required || d.action !== 'fill' || !['text', 'email', 'tel', 'url', 'number', 'textarea'].includes(f.kind)) continue;
    const kept = await page.locator(`[data-sl="${f.id}"]`).first().inputValue({ timeout: 2_000 }).catch(() => 'unreadable');
    if (!kept.trim() && !stops.includes(`Could not fill "${f.label}"`)) { stops.push(`Could not fill "${f.label}"`); ask(f); }
  }

  if (opts.screenshot) await page.screenshot({ path: opts.screenshot, fullPage: true, type: 'jpeg', quality: 70 }).catch(() => {});

  if (stops.length) {
    if (!opts.submit) return { status: 'dry_run', answers, stops, questions: [...asked.values()] };
    return { status: 'needs_human', reason: [...new Set(stops)].slice(0, 12).join('\n').slice(0, 1500), answers, questions: [...asked.values()] };
  }
  if (!opts.submit) return { status: 'dry_run', answers, stops, questions: [...asked.values()] };

  const submit = page.locator('button[type="submit"]:visible, input[type="submit"]:visible, button:visible')
    .filter({ hasText: /submit|send application|apply/i })
    .filter({ hasNotText: /linkedin|indeed|seek|google|autofill|import/i }).last();
  if (!(await submit.count())) return { status: 'failed', error: 'Could not find the submit button.', retry: false, answers };

  // Last check (auto apply still on, job not passed) and the submission intent
  // is written down, so a crash after the click is never retried blindly.
  const gate = opts.beforeSubmit ? await opts.beforeSubmit() : 'go';
  if (gate === 'cancel') {
    return { status: 'cancelled', reason: 'Cancelled before submitting: auto apply was switched off, the job was passed, or the company was excluded.', answers };
  }
  if (gate === 'retry') {
    return { status: 'failed', error: 'Could not confirm the application is still wanted; will retry.', retry: true, answers };
  }

  const before = page.url();
  // Some forms already say "thank you for your interest" before submitting.
  // Only a confirmation that appears after the click counts.
  const textBefore = (await page.textContent('body').catch(() => '')) ?? '';
  const successBefore = SUCCESS.test(textBefore);
  await submit.click();

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(1_000);
    const text = (await page.textContent('body').catch(() => '')) ?? '';
    const urlConfirms = page.url() !== before && /(confirm|thank|success)/i.test(page.url());
    // With confirmation wording already on the page, only more of it counts:
    // a loading state that hides the button proves nothing.
    const newConfirmation = successBefore
      ? countSuccess(text) > countSuccess(textBefore)
      : SUCCESS.test(text);
    if (urlConfirms || newConfirmation) {
      return { status: 'submitted', ref: page.url(), answers };
    }
    if (await visibleChallenge(page)) {
      return { status: 'needs_human', reason: 'A human-verification check appeared when submitting.', answers };
    }
    if (await page.locator(CODE_BOX).locator('visible=true').count().catch(() => 0)) return { status: 'needs_human', reason: CODE_REASON, answers };
  }

  const invalid = await page.locator('[aria-invalid="true"], .error:visible, [class*="error" i]:visible').allTextContents().catch(() => []);
  const msg = invalid.map((t) => t.trim()).filter(Boolean).slice(0, 3).join('; ');
  return msg
    ? { status: 'needs_human', reason: `The form rejected an answer: ${msg}`.slice(0, 400), answers }
    // After the click we cannot know whether it went through: never retry it.
    : { status: 'needs_human', reason: 'Submitted, but no confirmation appeared within 30 seconds. Check your email or the employer site.', answers };
}
