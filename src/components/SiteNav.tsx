'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Logo, Wordmark } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';

// Rooted, because this header is also on the legal and post-a-job pages.
const LINKS = [
  { href: '/#how', label: 'How it works' },
  { href: '/#pricing', label: 'Pricing' },
  { href: '/#faq', label: 'FAQ' },
  { href: '/post-job', label: 'For employers' },
];

export function SiteNav() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="nav">
      <nav className="nav-in" aria-label="Main">
        <Link className="brandlink" href="/" aria-label="ShortlizAI home"><Logo size={22} /><Wordmark /></Link>
        <div className="nav-links">{LINKS.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}</div>
        <div className="nav-cta">
          <ThemeToggle />
          <Link className="btn btn-quiet btn-sm" href="/login">Log in</Link>
          <Link className="btn btn-primary btn-sm" href="/login?mode=signup">Get started</Link>
          <button type="button" className="nav-burger" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </nav>
      {open && (
        <div className="nav-sheet">
          {LINKS.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</Link>)}
          <Link className="btn btn-ghost btn-block" href="/login" onClick={() => setOpen(false)}>Log in</Link>
          <Link className="btn btn-primary btn-block" href="/login?mode=signup" onClick={() => setOpen(false)}>Get started</Link>
        </div>
      )}
    </header>
  );
}
