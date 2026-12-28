'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check } from 'lucide-react';

const TIERS = [
  {
    id: 'free', name: 'Free', monthly: 0, apps: 25,
    bullets: ['Every job on every board', 'Match scores with the reasoning shown', 'Resume tailoring with the no-invention check'],
  },
  {
    id: 'pro', name: 'Pro', monthly: 499, apps: 600, featured: true,
    bullets: ['Everything in Free', 'Saved jobs and full history', 'Priority in each scoring run'],
  },
  {
    id: 'power', name: 'Power', monthly: 1299, apps: 1500,
    bullets: ['Everything in Pro', 'Several resume profiles', 'New boards as they are added'],
  },
];

export function Pricing() {
  const [quarterly, setQuarterly] = useState(false);
  // A quarter at 16% off, stated per month so the columns compare.
  const price = (m: number) => (quarterly ? Math.round(m * 0.84) : m);
  const inr = (v: number) => v.toLocaleString('en-IN');

  return (
    <>
      <h2 className="h2">Pricing</h2>
      <p>Every plan has the whole product. They differ in how many applications you can send.</p>
      <div className="toggle" role="group" aria-label="Billing period">
        {[false, true].map((q) => (
          <button key={String(q)} type="button" className={quarterly === q ? 'on' : ''} onClick={() => setQuarterly(q)} aria-pressed={quarterly === q}>
            {q ? <>Quarterly <small>16% off</small></> : 'Monthly'}
          </button>
        ))}
      </div>

      <div className="tiers">
        {TIERS.map((t) => (
          <div key={t.id} className={`tier${t.featured ? ' featured' : ''}`}>
            <div className="tier-top"><h3>{t.name}</h3></div>
            <div className="tier-price">₹{inr(price(t.monthly))} <span>/ month</span></div>
            <p className="tier-bill">
              {t.monthly === 0 ? 'Free forever, no card.'
                : quarterly ? `Billed ₹${inr(price(t.monthly) * 3)} every quarter.`
                : `Billed ₹${inr(t.monthly)} every month.`}
            </p>
            <ul>
              <li><Check />{inr(t.apps)} applications every 30 days</li>
              {t.bullets.map((b) => <li key={b}><Check />{b}</li>)}
            </ul>
            <Link className={`btn btn-block ${t.featured ? 'btn-primary' : 'btn-ghost'}`} href="/login?mode=signup">Start free</Link>
          </div>
        ))}
      </div>

      <p className="price-note">Billing is not switched on yet, so every account is on Free today.</p>
    </>
  );
}
