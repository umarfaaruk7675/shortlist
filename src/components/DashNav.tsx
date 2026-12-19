'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/dashboard/jobs', label: 'Browse jobs' },
  { href: '/dashboard/auto', label: 'Auto Apply' },
  { href: '/dashboard/applications', label: 'Tracker' },
  { href: '/dashboard/settings', label: 'Profile' },
];

export function DashNav() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((t) => {
        // /dashboard would otherwise light up on every child route.
        const on = t.href === '/dashboard' ? path === '/dashboard' : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
