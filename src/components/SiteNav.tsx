'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { Logo } from '@/components/Brand';

const LINKS = [
  { href: '#how', label: 'How it works' },
  { href: '#scoring', label: 'Scoring' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#limits', label: "What it won't do" },
  { href: '#faq', label: 'FAQ' },
];

/**
 * A floating pill header. It lifts off the canvas once you scroll, so the
 * page reads as one surface at the top and the bar earns its shadow only
 * when there is content behind it.
 *
 * The small-screen menu is the part that matters: before this, the links
 * simply vanished below 900px with nothing to open in their place.
 */
export function SiteNav() {
  const [open, setOpen] = useState(false);
  const [lifted, setLifted] = useState(false);

  useEffect(() => {
    const onScroll = () => setLifted(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // An open menu must not leave the page scrolling underneath it, and Escape
  // has to close it — a menu you can only leave by tapping the X is a trap.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="navwrap">
      <nav className={`navpill${lifted ? ' lifted' : ''}`}>
        <Link className="navbrand" href="/" aria-label="Shortlist home">
          <Logo size={20} />
          <span className="brand-word">Shortlist</span>
        </Link>

        <div className="navlinks">
          {LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
        </div>

        <div className="navcta">
          <Link className="btn-ghost" href="/login">Log in</Link>
          <Link className="btn-dark" href="/login">Get started</Link>
          <button
            type="button"
            className="navburger"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              {open ? (
                <>
                  <path d="M5 5l10 10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  <path d="M15 5L5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <path d="M3 6h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  <path d="M3 10h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  <path d="M3 14h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </>
              )}
            </svg>
          </button>
        </div>
      </nav>

      {open && (
        <>
          <button className="navscrim" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="navsheet" role="dialog" aria-label="Menu">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>
            ))}
            <div className="navsheet-rule" />
            <Link className="btn-ghost wide" href="/login" onClick={() => setOpen(false)}>Log in</Link>
            <Link className="btn-dark wide" href="/login" onClick={() => setOpen(false)}>Get started</Link>
          </div>
        </>
      )}
    </div>
  );
}
