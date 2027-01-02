/** Filling one field with page events, the way typing and clicking would. */
import { LIST_OPTIONS, MAX_OPTIONS, OTHER_TERMS, SCHOOL, matchInList, pickPlace, plain, searchTerms, type RawField } from '../../worker/form';
import { isOtherSchool, type Decision } from '../../worker/answers';

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
export const field = (id: string, opt?: number) => document.querySelector<HTMLElement>(`[data-sl="${id}"]${opt === undefined ? '' : `[data-sl-opt="${opt}"]`}`);

const LIST = LIST_OPTIONS.replace(/:visible/g, '');
const choices = () => Array.from(document.querySelectorAll<HTMLElement>(LIST)).filter((o) => shown(o) && plain(o.textContent ?? ''));
const words = (els: HTMLElement[]) => els.map((o) => plain(o.textContent ?? ''));

function press(el: HTMLElement) {
  const o = { bubbles: true, cancelable: true, composed: true, button: 0, view: window };
  el.dispatchEvent(new PointerEvent('pointerdown', o));
  el.dispatchEvent(new MouseEvent('mousedown', o));
  el.dispatchEvent(new PointerEvent('pointerup', o));
  el.dispatchEvent(new MouseEvent('mouseup', o));
  el.click();
}
const hit = (el: HTMLElement, k: string) => {
  for (const t of ['keydown', 'keyup']) el.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, bubbles: true, cancelable: true }));
};
function type(el: HTMLElement, value: string) {
  (el as HTMLInputElement).value = value;
  el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
}
export function put(el: HTMLElement, value: string) {
  el.focus();
  type(el, value);
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
}
/** Pressing a ticked box would clear it. */
const tick = (el: HTMLElement | null) => { if (!el) throw new Error('missing'); if (!(el as HTMLInputElement).checked) el.click(); };

async function openList(el: HTMLElement): Promise<HTMLElement[]> {
  el.scrollIntoView({ block: 'center' });
  el.focus();
  await wait(50);
  press(el);
  for (let i = 0; i < 4; i++) { await wait(200); if (choices().length) return choices(); }
  hit(el, 'ArrowDown');
  await wait(250);
  return choices();
}

export async function readList(id: string): Promise<string[]> {
  const el = field(id);
  if (!el) return [];
  const opts = words(await openList(el));
  hit(el, 'Escape');
  el.blur();
  await wait(80);
  return opts.length > MAX_OPTIONS ? [] : [...new Set(opts)];
}

async function fromList(f: RawField, value: string, place: string): Promise<string | void> {
  const el = field(f.id)!;
  const take = async (els: HTMLElement[], at: number) => { press(els[at]!); await wait(150); };
  let els = await openList(el);
  let at = matchInList(words(els), f.label, value, place);
  if (at >= 0) return take(els, at);
  for (const q of searchTerms(value)) {
    type(el, q);
    for (let i = 0; i < 8; i++) {
      await wait(400);
      els = choices();
      at = matchInList(words(els), f.label, value, place);
      if (at >= 0) return take(els, at);
    }
  }
  if (SCHOOL.test(f.label)) {
    for (const q of OTHER_TERMS) {
      type(el, q);
      for (let i = 0; i < 4; i++) {
        await wait(400);
        els = choices();
        at = words(els).findIndex(isOtherSchool);
        if (at >= 0) { const name = words(els)[at]; await take(els, at); return name; }
      }
    }
  }
  type(el, '');
  hit(el, 'Escape');
  el.blur();
  throw new Error('no matching entry');
}

/** Lever keeps a location only when it is chosen from its suggestions. */
async function leverPlace(el: HTMLElement, place: string) {
  el.scrollIntoView({ block: 'center' });
  el.focus();
  const city = place.split(',')[0]!.trim();
  for (let i = 1; i <= city.length; i++) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: city[i - 1], bubbles: true }));
    type(el, city.slice(0, i));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: city[i - 1], bubbles: true }));
    await wait(40);
  }
  for (let i = 0; i < 12; i++) {
    await wait(400);
    const els = Array.from(document.querySelectorAll<HTMLElement>('.dropdown-location')).filter(shown);
    const at = pickPlace(words(els), place);
    if (at >= 0) { press(els[at]!); await wait(150); return; }
  }
  throw new Error('no matching place');
}

export async function fillField(f: RawField, d: Decision, file: () => File, place: string): Promise<string | void> {
  const el = field(f.id);
  if (!el) throw new Error('missing');
  if (d.action === 'resume') {
    const dt = new DataTransfer();
    dt.items.add(file());
    (el as HTMLInputElement).files = dt.files;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  if (d.action === 'check') return tick(el);
  if (d.action !== 'fill') return;
  switch (f.kind) {
    case 'select': {
      const s = el as HTMLSelectElement;
      const i = Array.from(s.options).findIndex((o) => o.text.trim() === d.value);
      if (i < 0) throw new Error('missing');
      s.selectedIndex = i;
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    case 'radio': return tick(field(f.id, f.options.indexOf(d.value)));
    case 'buttons': { const b = field(f.id, f.options.indexOf(d.value)); if (!b) throw new Error('missing'); return press(b); }
    case 'multi': for (const v of d.value.split('\n')) tick(field(f.id, f.options.indexOf(v))); return;
    case 'combobox': return fromList(f, d.value, place);
    default:
      if (el.classList.contains('location-input')) return leverPlace(el, place || d.value);
      return put(el, d.value);
  }
}
