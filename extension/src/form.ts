/**
 * On an employer's form that the user opened from Shortliz: fill it, show what
 * is left, and notice the employer's confirmation. It never presses Submit and
 * never touches a human check. On any other page it stops at the first line of run().
 */
import { OTHER_BOX, SUCCESS, choseOther, collectFields, countSuccess, findOtherBox, planFields, type RawField } from '../../worker/form';
import { jobKey, type FormPacket } from '../../src/lib/extension';
import { field, fillField, put, readList, shown, wait } from './dom';
import { panel } from './panel';
import type { ToBackground } from './types';

const ask = <T>(m: ToBackground) => chrome.runtime.sendMessage(m) as Promise<T>;
const pageText = () => document.body?.textContent ?? '';
const confirmsInUrl = () => { const k = jobKey(location.href); return !!k && /(confirm|thank|success)/i.test(location.href.split(k)[1] ?? ''); };

const nameOf = (f: RawField) => (f.label.length > 90 ? `${f.label.slice(0, 89)}\u2026` : f.label);

async function findForm(): Promise<RawField[]> {
  for (let i = 0; i < 40; i++) {
    const fields = collectFields().filter((f) => f.label || f.kind === 'file');
    if (fields.length >= 3) { await wait(600); return collectFields().filter((f) => f.label || f.kind === 'file'); }
    // Some pages show the description first, with a button that opens the form.
    if (i === 6) Array.from(document.querySelectorAll<HTMLElement>('button')).find((b) => shown(b) && /^apply( now| for this job)?$/i.test((b.textContent ?? '').trim()))?.click();
    await wait(500);
  }
  return [];
}

async function fillForm(p: FormPacket, ui: ReturnType<typeof panel>) {
  ui.busy('Reading the form…');
  const fields = await findForm();
  if (!fields.length) { ui.problem('No form found on this page. The job may have closed, or the employer wants you to sign in first.'); return; }
  for (const f of fields) if (f.kind === 'combobox') f.options = await readList(f.id);

  const plan = planFields(fields, p.applicant);
  const a = p.applicant;
  const place = [a.city, a.state, a.country].filter(Boolean).join(', ');
  const file = () => new File([Uint8Array.from(atob(p.resume.base64), (c) => c.charCodeAt(0))], p.resume.name, { type: 'application/pdf' });
  const left = new Map<string, string>();
  let done = 0;
  const todo = plan.filter((x) => x.f.id && x.d.action !== 'skip' && x.d.action !== 'stop')
    // Resume first: some forms read it and prefill boxes, which our answers then correct.
    .sort((x, y) => Number(y.d.action === 'resume') - Number(x.d.action === 'resume'));
  for (const { f, d } of todo) {
    ui.busy(`Filling ${done + 1} of ${todo.length}…`);
    try {
      const got = await fillField(f, d, file, place);
      const school = a.education?.school;
      if (school && choseOther(f, d, got)) { await wait(400); if (findOtherBox(OTHER_BOX)) put(field('sl-other')!, school); }
      if (d.action === 'resume') await wait(2_500);
      done++;
    } catch { if (f.required) left.set(f.id, nameOf(f)); }
  }
  await wait(300);
  for (const { f, d } of plan) {
    if (d.action === 'stop') left.set(f.id || 'resume', nameOf(f));
    // Some boxes empty themselves after typing.
    else if (f.required && d.action === 'fill' && ['text', 'email', 'tel', 'url', 'number', 'textarea'].includes(f.kind) && !(field(f.id) as HTMLInputElement | null)?.value?.trim()) left.set(f.id, nameOf(f));
  }
  window.scrollTo({ top: 0 });
  ui.ready(done, [...left].map(([id, label]) => ({ label, go: () => { const el = field(id); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true }); } })));
}

async function run() {
  if (window !== window.top || !jobKey(location.href)) return;
  const p = await ask<FormPacket | null>({ type: 'packet' }).catch(() => null);
  if (!p) return;
  const ui = panel(p, () => void fillForm(p, ui), () => void ask({ type: 'skip' }));
  let over = false;
  const sent = async () => { if (over) return; over = true; await ask({ type: 'sent', ref: location.href }).catch(() => {}); ui.sent(); };
  if (confirmsInUrl()) return sent();

  // Only what appears after the user's own press counts as a confirmation.
  let watching = false;
  const watch = async () => {
    if (watching) return;
    watching = true;
    const before = countSuccess(pageText());
    for (let i = 0; i < 900 && !over; i++) {
      await wait(1_000);
      const now = pageText();
      if (confirmsInUrl() || (before ? countSuccess(now) > before : SUCCESS.test(now))) return sent();
    }
    watching = false;
  };
  document.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest?.('button, input[type="submit"]');
    if (e.isTrusted && b && /submit|send application|apply/i.test(`${b.textContent} ${(b as HTMLInputElement).value ?? ''}`)) void watch();
  }, true);
  document.addEventListener('submit', (e) => { if (e.isTrusted) void watch(); }, true);

  await fillForm(p, ui);
}
void run();
