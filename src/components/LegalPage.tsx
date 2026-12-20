import Link from 'next/link';
import { SiteNav } from '@/components/SiteNav';

/** Shared layout for the privacy policy and terms: plain, readable, one column. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="legal-wrap">
      <SiteNav />
      <main className="legal">
        <h1>{title}</h1>
        <p className="legal-updated">Last updated {updated}</p>
        {children}
        <p className="legal-foot"><Link href="/privacy">Privacy policy</Link> · <Link href="/terms">Terms of use</Link> · <Link href="/">Home</Link></p>
      </main>
    </div>
  );
}
