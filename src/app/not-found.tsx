import Link from 'next/link';
import { SiteNav } from '@/components/SiteNav';

export default function NotFound() {
  return (
    <div className="legal-wrap">
      <SiteNav />
      <main className="legal" style={{ textAlign: 'center' }}>
        <h1>Page not found</h1>
        <p>This page does not exist, or the job was removed by the employer.</p>
        <p style={{ marginTop: 24 }}>
          <Link className="btn btn-primary" href="/dashboard">Go to your dashboard</Link>{' '}
          <Link className="btn btn-ghost" href="/">Home</Link>
        </p>
      </main>
    </div>
  );
}
