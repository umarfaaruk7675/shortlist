'use client';

import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { AUTH_BASIS, COUNTRIES } from '@/lib/countries';
import { isSettled } from '@/lib/work-auth';
import { EASE } from '@/components/motion';

/** The boxes setup and Profile share, so a detail is asked the same way in both. */

export interface Contact {
  fullName: string; phone: string; addressLine: string; city: string; state: string;
  postalCode: string; country: string; expectedSalary: string; linkedinUrl: string;
}

export interface WorkCountry { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis: string }

type Change = (patch: Partial<Contact>) => void;
type Ev = React.ChangeEvent<HTMLInputElement | HTMLSelectElement>;

/** The questions application forms ask over and over. Answer once here. */
export const PREF_QUESTIONS: { id: string; q: string; hint?: string; opts: string[] }[] = [
  { id: 'inPerson', q: 'Open to in-person work?', opts: ['Yes', 'No'] },
  { id: 'relocate', q: 'Willing to relocate?', opts: ['Yes', 'No'] },
  { id: 'startNow', q: 'Can you start immediately?', opts: ['Yes', 'No'] },
  { id: 'transport', q: 'Reliable transportation?', opts: ['Yes', 'No'] },
  {
    id: 'accommodations',
    q: 'Need workplace accommodations?',
    hint: 'Employers must ask. You never have to answer.',
    opts: ['Yes', 'No', 'Prefer not to say'],
  },
];

export function TagList({ items, remove }: { items: string[]; remove: (v: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="tags">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.span className="tag" key={t} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.18 }}>
            {t}
            <button type="button" onClick={() => remove(t)} aria-label={`Remove ${t}`}><X /></button>
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}

const yn = (on: boolean | null, set: (v: boolean) => void) => (
  <div className="seg">
    <button type="button" className={on === true ? 'on' : ''} aria-pressed={on === true} onClick={() => set(true)}>Yes</button>
    <button type="button" className={on === false ? 'on' : ''} aria-pressed={on === false} onClick={() => set(false)}>No</button>
  </div>
);

export function ContactFields({ f, onChange }: { f: Contact; onChange: Change }) {
  const set = (k: keyof Contact) => (e: Ev) => onChange({ [k]: e.target.value });
  return (
    <>
      <div className="field">
        <label className="label" htmlFor="ob-name">Full name</label>
        <input id="ob-name" type="text" autoComplete="name" className="input"
          value={f.fullName} onChange={set('fullName')} placeholder="As it appears on your resume" />
      </div>

      <div className="row-2">
        <div className="field">
          <label className="label" htmlFor="ob-phone">Phone</label>
          <input id="ob-phone" type="tel" inputMode="tel" autoComplete="tel" className="input"
            value={f.phone} onChange={set('phone')} placeholder="+91 98765 43210" />
        </div>
        <div className="field">
          <label className="label" htmlFor="ob-sal">Expected salary <span className="opt">optional</span></label>
          <input id="ob-sal" type="text" className="input"
            value={f.expectedSalary} onChange={set('expectedSalary')} placeholder="₹12,00,000" />
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="ob-li">LinkedIn profile <span className="opt">optional, most forms ask</span></label>
        <input id="ob-li" type="url" autoComplete="url" className="input"
          value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://www.linkedin.com/in/your-name" />
      </div>
    </>
  );
}

export function AddressFields({ f, onChange }: { f: Contact; onChange: Change }) {
  const set = (k: keyof Contact) => (e: Ev) => onChange({ [k]: e.target.value });
  return (
    <>
      <div className="field">
        <label className="label" htmlFor="ob-addr">Address</label>
        <input id="ob-addr" type="text" autoComplete="street-address" className="input"
          value={f.addressLine} onChange={set('addressLine')} placeholder="Street and number" />
      </div>

      <div className="row-2">
        <div className="field">
          <label className="label" htmlFor="ob-city">City</label>
          <input id="ob-city" type="text" autoComplete="address-level2" className="input"
            value={f.city} onChange={set('city')} placeholder="Hyderabad" />
        </div>
        <div className="field">
          <label className="label" htmlFor="ob-zip">Postcode / ZIP</label>
          <input id="ob-zip" type="text" inputMode="numeric" autoComplete="postal-code" className="input"
            value={f.postalCode} onChange={set('postalCode')} placeholder="500001" />
        </div>
      </div>

      <div className="row-2">
        <div className="field">
          <label className="label" htmlFor="ob-country">Country</label>
          <select id="ob-country" autoComplete="country-name" className="input" value={f.country} onChange={set('country')}>
            <option value="">Select a country…</option>
            {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="ob-state">State / region</label>
          <input id="ob-state" type="text" autoComplete="address-level1" className="input"
            value={f.state} onChange={set('state')} placeholder="Telangana" />
        </div>
      </div>
    </>
  );
}

export function WorkFields({ citizenship, setCitizenship, workCountries, setWorkCountries }: {
  citizenship: string[]; setCitizenship: (fn: (xs: string[]) => string[]) => void;
  workCountries: WorkCountry[]; setWorkCountries: (fn: (xs: WorkCountry[]) => WorkCountry[]) => void;
}) {
  const addWorkCountry = (name: string) => {
    if (name) setWorkCountries((cs) => (cs.some((c) => c.country === name) ? cs : [...cs, { country: name, authorized: null, needsSponsorship: null, basis: '' }]));
  };
  const patchCountry = (name: string, patch: Partial<WorkCountry>) => setWorkCountries((cs) => cs.map((c) => (c.country === name ? { ...c, ...patch } : c)));
  return (
    <>
      <div className="field">
        <label className="label" htmlFor="ob-cit">Countries of citizenship</label>
        <TagList items={citizenship} remove={(c) => setCitizenship((xs) => xs.filter((x) => x !== c))} />
        <select
          id="ob-cit" className="input" value=""
          onChange={(e) => { const v = e.target.value; if (v && !citizenship.includes(v)) setCitizenship((xs) => [...xs, v]); }}
        >
          <option value="">Add a citizenship…</option>
          {COUNTRIES.filter((c) => !citizenship.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="field">
        <label className="label" htmlFor="ob-work">Countries where you want to work <span className="req">required</span></label>
        <select id="ob-work" className="input" value="" onChange={(e) => addWorkCountry(e.target.value)}>
          <option value="">Add a country…</option>
          {COUNTRIES.filter((c) => !workCountries.some((w) => w.country === c)).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <AnimatePresence initial={false}>
        {workCountries.map((wc) => (
          <motion.div
            className="ob-country"
            key={wc.country}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            style={{ overflow: 'hidden' }}
          >
            <div className="ob-country-head">
              <b>{wc.country}</b>
              <button className="btn btn-quiet btn-sm" type="button" onClick={() => setWorkCountries((cs) => cs.filter((c) => c.country !== wc.country))}>
                <X /> Remove
              </button>
            </div>
            {citizenship.includes(wc.country) ? (
              <p className="hint">You are a citizen here, so we tell employers you need no visa or sponsorship.</p>
            ) : (
              <>
                <div className="ob-q">Your status in {wc.country}</div>
                <select className="input" aria-label={`Your status in ${wc.country}`}
                  value={wc.basis} onChange={(e) => patchCountry(wc.country, { basis: e.target.value, ...(e.target.value === 'Not authorised yet' ? { authorized: false } : {}) })}>
                  <option value="">Choose one</option>
                  {AUTH_BASIS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                {isSettled(wc, citizenship) ? (
                  <p className="hint">We tell employers you need no visa or sponsorship.</p>
                ) : (
                  <>
                    {wc.basis !== 'Not authorised yet' && (
                      <>
                        <div className="ob-q">Can you legally work in {wc.country} today?</div>
                        {yn(wc.authorized, (v) => patchCountry(wc.country, { authorized: v }))}
                      </>
                    )}
                    <div className="ob-q">Will an employer in {wc.country} need to sponsor your visa?</div>
                    {yn(wc.needsSponsorship, (v) => patchCountry(wc.country, { needsSponsorship: v }))}
                  </>
                )}
              </>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </>
  );
}

export function PreferenceFields({ answers, onChange }: { answers: Record<string, string>; onChange: (id: string, value: string) => void }) {
  return (
    <>
      {PREF_QUESTIONS.map((pq) => (
        <div className="ob-pref" key={pq.id}>
          <div>
            <b>{pq.q}</b>
            {pq.hint && <span>{pq.hint}</span>}
          </div>
          <div className="seg">
            {pq.opts.map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={answers[pq.id] === o}
                className={answers[pq.id] === o ? 'on' : ''}
                onClick={() => onChange(pq.id, o)}
              >{o}</button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
