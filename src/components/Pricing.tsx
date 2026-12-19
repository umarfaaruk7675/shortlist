'use client';

import Link from 'next/link';
import { useState } from 'react';

const TIERS = [
  {
    id: 'free', name: 'Free', monthly: 0, line: 'Enough to see whether it finds your kind of role.',
    apps: 25,
    bullets: ['Every job on every board', 'Match scoring with the reasoning shown', 'Resume tailoring with the anti-invention check'],
    cta: 'Start free', solid: false,
  },
  {
    id: 'pro', name: 'Pro', monthly: 499, line: 'For a search you are actually running, not browsing.',
    apps: 600, featured: true,
    bullets: ['Everything in Free', 'Saved jobs and full application history', 'Priority place in each scoring run'],
    cta: 'Start free, upgrade later', solid: true,
  },
  {
    id: 'power', name: 'Power', monthly: 1299, line: 'Hit every match the morning it goes up.',
    apps: 1500,
    bullets: ['Everything in Pro', 'Several resume profiles', 'New boards as they are added'],
    cta: 'Start free, upgrade later', solid: false,
  },
];

export function Pricing() {
  const [quarterly, setQuarterly] = useState(false);
  // A quarter at a sixth off, stated as a monthly figure so the columns compare.
  const price = (m: number) => (quarterly ? Math.round((m * 3 * 0.84) / 3) : m);

  return (
    <>
      <div className="price-head">
        <div>
          <div className="eyebrow-sm">Pricing.</div>
          <h2 className="bighead">Pay for the applications. Not the tool.</h2>
          <p className="lede">Every tier has the whole product. They differ only in how many applications you can send.</p>
        </div>
        <div className="toggle" role="group" aria-label="Billing period">
          <button className={quarterly ? '' : 'on'} onClick={() => setQuarterly(false)}>Monthly</button>
          <button className={quarterly ? 'on' : ''} onClick={() => setQuarterly(true)}>Quarterly</button>
        </div>
      </div>

      <div className="tiers2">
        {TIERS.map((t) => (
          <div className={`tier2${t.featured ? ' featured' : ''}`} key={t.id}>
            <div className="tier2-top">
              <h3>{t.name}</h3>
              {t.featured && <span className="tier2-flag"><i /> Most useful</span>}
            </div>
            <p className="tier2-price">
              ₹{price(t.monthly).toLocaleString('en-IN')}<span>/ month</span>
            </p>
            <p className="tier2-bill">
              {t.monthly === 0
                ? 'Free, with no card.'
                : quarterly
                  ? `Billed quarterly at ₹${(price(t.monthly) * 3).toLocaleString('en-IN')}.`
                  : `Billed monthly at ₹${t.monthly.toLocaleString('en-IN')}.`}
            </p>
            <p className="tier2-line">{t.line}</p>
            <div className="tier2-rule" />
            <p className="tier2-got">You get</p>
            <p className="tier2-n">{t.apps.toLocaleString('en-IN')}<span>applications</span></p>
            <p className="tier2-cycle">per 30-day cycle.</p>
            <ul className="tier2-ul">
              {t.bullets.map((b) => <li key={b}>{b}</li>)}
            </ul>
            <Link className={`btn-pill ${t.solid ? 'ghost' : 'solid'} tier2-cta`} href="/login">{t.cta}</Link>
          </div>
        ))}
      </div>

      <p className="statnote">
        Billing is not switched on. Every account is on Free today, and these numbers are what the
        tiers will be — not what anyone is being charged.
      </p>
    </>
  );
}
