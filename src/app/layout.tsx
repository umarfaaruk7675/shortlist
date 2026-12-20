import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import { MotionProvider } from '@/components/motion';
import { Cursor } from '@/components/Cursor';
import './globals.css';

export const metadata: Metadata = {
  title: 'Shortliz | apply to the jobs that actually fit',
  description:
    'Shortliz reads each job description, scores it against your real experience, and rewrites your resume so an ATS can read it, without ever inventing a skill.',
  robots: { index: true, follow: true },
  metadataBase: new URL('https://shortlizai.com'),
  applicationName: 'Shortliz',
  openGraph: { siteName: 'Shortliz', type: 'website' },
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <MotionProvider>
          {children}
          <Cursor />
        </MotionProvider>
      </body>
    </html>
  );
}
