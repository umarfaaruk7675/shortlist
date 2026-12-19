'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check } from 'lucide-react';
import { EASE, Stagger, StaggerItem } from '@/components/motion';

const TIERS = [
  {
    id: 'free', name: 'Free', monthly: 0, apps: 25,
    line: 'Enough to see whether it finds your kind of role.',
    bullets: ['Every job on every board', 'Match scores with the reasoning shown', 'Resume tailoring with the no-invention check'],
    cta: 'Start free',
  },
  {
    id: 'pro', name: 'Pro', monthly: 499, apps: 600, featured: true,
    line: 'For a search you are actually running, not browsing.',
    bullets: ['Everything in Free', 'Saved jobs and full history', 'Priority in each scoring run'],
    cta: 'Start free, upgrade later',
  },
  {
    id: 'power', name: 'Power', monthly: 1299, apps: 1500,
    line: 'Hit every match the morning it goes up.',
    bullets: ['Everything in Pro', 'Several resume profiles', 'New boards as they are added'],
    cta: 'Start free, upgrade later',
  },
];

export function Pricing() {
  const [quarterly, setQuarterly] = useState(false);
  // A quarter at 16% off, stated per month so the columns compare.
  const price = (m: number) => (quarterly ? Math.round(m * 0.84) : m);
  const inr = (v: number) => v.toLocaleString('en-IN');

  return (
    <>
      <div className="price-top">
        <div className="section-head">
          <div className="kicker">Pricing</div>
          <h2 className="h2">Pay for applications, <em>not the tool.</em></h2>
          <p className="lede">Every plan has the whole product. They differ only in how many applications you can send.</p>
        </div>
        <div className="toggle" role="group" aria-label="Billing period">
          {[false, true].map((q) => (
            <button key={String(q)} className={quarterly === q ? 'on' : ''} onClick={() => setQuarterly(q)} aria-pressed={quarterly === q}>
              {quarterly === q && <motion.span layoutId="price-knob" className="toggle-knob" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              {q ? <>Quarterly <small>-16%</small></> : 'Monthly'}
            </button>
          ))}
        </div>
      </div>

      <Stagger className="tiers">
        {TIERS.map((t) => (
          <StaggerItem key={t.id} className={`tier${t.featured ? ' featured' : ''}`} whileHover={{ y: -4 }} transition={{ duration: 0.25 }}>
            <div className="tier-top">
              <h3>{t.name}</h3>
              {t.featured && <span className="tier-flag">Most popular</span>}
            </div>
            <div className="tier-price">
              ₹
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.b
                  key={price(t.monthly)}
                  style={{ fontWeight: 'inherit', display: 'inline-block' }}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ duration: 0.3, ease: EASE }}
                >
                  {inr(price(t.monthly))}
                </motion.b>
              </AnimatePresence>
              <span>/ month</span>
            </div>
            <p className="tier-bill">
              {t.monthly === 0 ? 'Free forever, no card.'
                : quarterly ? `Billed ₹${inr(price(t.monthly) * 3)} every quarter.`
                : `Billed ₹${inr(t.monthly)} every month.`}
            </p>
            <p className="tier-line">{t.line}</p>
            <div className="tier-apps"><b>{inr(t.apps)}</b>applications per 30 days</div>
            <ul>
              {t.bullets.map((b) => <li key={b}><Check />{b}</li>)}
            </ul>
            <Link className={`btn btn-block ${t.featured ? 'btn-ghost' : 'btn-primary'}`} href="/login?mode=signup">{t.cta}</Link>
          </StaggerItem>
        ))}
      </Stagger>

      <p className="price-note">Billing is not switched on yet, so every account is on Free today.</p>
    </>
  );
}
