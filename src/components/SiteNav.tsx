'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { Logo, Wordmark } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';
import { EASE } from '@/components/motion';

const LINKS = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
];

/**
 * Floating pill header. Transparent over the hero, it frosts over once the
 * page scrolls. Links get a sliding hover pill; the mobile sheet animates in
 * and locks the page behind it.
 */
export function SiteNav() {
  const [open, setOpen] = useState(false);
  const [lifted, setLifted] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    const onScroll = () => setLifted(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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
    <motion.header
      className="nav"
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: EASE }}
    >
      <nav className={`nav-pill${lifted || open ? ' lifted' : ''}`} aria-label="Main">
        <Link className="brandlink" href="/" aria-label="ShortlizAI home">
          <Logo size={22} />
          <Wordmark />
        </Link>

        <div className="nav-links" onMouseLeave={() => setHover(null)}>
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} onMouseEnter={() => setHover(l.href)}>
              {hover === l.href && (
                <motion.span layoutId="nav-hover" className="nav-hover" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />
              )}
              {l.label}
            </a>
          ))}
        </div>

        <div className="nav-cta">
          <ThemeToggle />
          <Link className="btn btn-quiet btn-sm nav-employers" href="/post-job">For employers</Link>
          <Link className="btn btn-quiet btn-sm" href="/login">Log in</Link>
          <Link className="btn btn-primary btn-sm" href="/login?mode=signup">Get started</Link>
          <button
            type="button"
            className="nav-burger"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <>
            <motion.button
              key="scrim"
              className="nav-scrim"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.div
              key="sheet"
              className="nav-sheet"
              role="dialog"
              aria-label="Menu"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              {LINKS.map((l) => (
                <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>
              ))}
              <a href="/post-job" onClick={() => setOpen(false)}>For employers: post a job</a>
              <hr />
              <Link className="btn btn-ghost btn-block" href="/login" onClick={() => setOpen(false)}>Log in</Link>
              <Link className="btn btn-primary btn-block" href="/login?mode=signup" onClick={() => setOpen(false)}>Get started</Link>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
