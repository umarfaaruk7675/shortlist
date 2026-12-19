import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Shortlist — apply to the jobs that actually fit',
  description:
    'Shortlist reads each job description, scores it against your real experience, rewrites your résumé so an ATS can read it, and applies for you.',
  robots: { index: true, follow: true },
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
