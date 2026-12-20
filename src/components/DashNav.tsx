'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import { Briefcase, LayoutDashboard, ListChecks, UserRound } from 'lucide-react';

const TABS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/jobs', label: 'Browse jobs', icon: Briefcase },
  { href: '/dashboard/applications', label: 'Tracker', icon: ListChecks },
  { href: '/dashboard/settings', label: 'Profile', icon: UserRound },
];

/** Top tabs on desktop; variant "bottom" is the phone tab bar, outside the header. */
export function DashNav({ variant = 'top' }: { variant?: 'top' | 'bottom' }) {
  const path = usePathname();
  return (
    <nav className={variant === 'bottom' ? 'tabs tabs-bottom' : 'tabs tabs-top'} aria-label="Sections">
      {TABS.map((t) => {
        // /dashboard would otherwise light up on every child route.
        const on = t.href === '/dashboard' ? path === '/dashboard' : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
            {on && <motion.span layoutId={`dash-tab-${variant}`} className="tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <t.icon />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
