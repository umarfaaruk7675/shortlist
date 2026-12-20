'use client';

import { useEffect } from 'react';

/** Any page that fails to load: say so plainly and offer a retry. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('page error', error.digest ?? error.message); }, [error]);
  return (
    <main className="legal" style={{ textAlign: 'center', paddingTop: 140 }}>
      <h1>Something went wrong</h1>
      <p>This page could not load. It is usually a brief network problem.</p>
      <p style={{ marginTop: 24 }}>
        <button type="button" className="btn btn-primary" onClick={() => reset()}>Try again</button>{' '}
        <a className="btn btn-ghost" href="/dashboard">Dashboard</a>
      </p>
    </main>
  );
}
