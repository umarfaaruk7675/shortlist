/** The small Shortliz card on the employer's page. Closed shadow root, text only. */
import type { FormPacket } from '../../src/lib/extension';

const CSS = `
:host{all:initial}
.card{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:300px;max-width:calc(100vw - 32px);max-height:60vh;overflow:auto;box-sizing:border-box;padding:14px 16px;background:#fff;color:#111;border:1px solid #ddd;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.14);font:14px/1.45 system-ui,sans-serif}
.top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:600}
p{margin:8px 0 0}ul{margin:6px 0 0;padding:0;list-style:none}li+li{margin-top:4px}
.m{color:#555}
button{font:inherit;cursor:pointer;border-radius:8px}
button:focus-visible{outline:2px solid #5b2bd6;outline-offset:2px}
.x{border:0;background:none;color:#555;min-width:28px;min-height:28px;font-size:18px;line-height:1}
.go{display:block;width:100%;text-align:left;border:1px solid #e2e2e2;background:#fafafa;color:#111;padding:7px 10px}
.go:hover{background:#f1f1f1}
.acts{display:flex;gap:16px;margin-top:10px}
.again{border:0;background:none;color:#5b2bd6;padding:4px 0}
`;

export function panel(p: FormPacket, again: () => void, skip: () => void) {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = CSS;
  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Shortliz');
  root.append(style, card);

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
  const say = (title: string, ...rest: HTMLElement[]) => {
    const top = make('div', '', 'top');
    const x = make('button', '\u00d7', 'x');
    x.setAttribute('aria-label', 'Hide');
    x.addEventListener('click', () => host.remove());
    const t = make('span', title);
    t.setAttribute('role', 'status');
    top.append(t, x);
    card.replaceChildren(top, ...rest);
    host.dataset.shortliz = title;
    if (!host.isConnected) document.documentElement.append(host);
  };
  const redo = () => { const b = make('button', 'Fill again', 'again'); b.addEventListener('click', again); return b; };
  const more = !!p.chain && p.chain.n < p.chain.total;
  const next = () => { const b = make('button', more ? 'Skip to the next one' : 'Skip this one', 'again'); b.addEventListener('click', skip); return b; };
  const acts = () => { const d = make('div', '', 'acts'); d.append(redo()); if (p.chain) d.append(next()); return d; };
  const about = () => make('p', [p.chain && `${p.chain.n} of ${p.chain.total}`, p.title, p.company].filter(Boolean).join(' \u00b7 '), 'm');

  return {
    busy: (text: string) => say(text, about()),
    problem: (text: string) => say('Not filled', make('p', text), acts()),
    ready(done: number, left: { label: string; go: () => void }[]) {
      const rest: HTMLElement[] = [about()];
      if (left.length) {
        rest.push(make('p', left.length === 1 ? 'One is left for you:' : `${left.length} are left for you:`));
        const ul = make('ul', '');
        for (const l of left) { const li = make('li', ''); const b = make('button', l.label, 'go'); b.addEventListener('click', l.go); li.append(b); ul.append(li); }
        rest.push(ul);
      }
      rest.push(make('p', 'Check the answers, then press the employer\u2019s Submit button. Shortliz never presses it for you.'), acts());
      say(`${done} ${done === 1 ? 'field' : 'fields'} filled`, ...rest);
    },
    sent: () => say('Application sent', about(), make('p', more ? 'The employer confirmed it. The next form opens here in a moment.' : 'The employer confirmed it. Your Tracker will show it as applied.')),
  };
}
