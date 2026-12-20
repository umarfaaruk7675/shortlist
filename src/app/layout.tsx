import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import { MotionProvider } from '@/components/motion';
import { Cursor } from '@/components/Cursor';
import { THEME_SCRIPT } from '@/components/ThemeToggle';
import './globals.css';

export const metadata: Metadata = {
  title: 'Shortliz | apply to the jobs that actually fit',
  description:
    'Shortliz reads each job description, scores it against your real experience, and rewrites your resume so an ATS can read it, without ever inventing a skill.',
  robots: { index: true, follow: true },
  // The live address: the custom domain once it is set as NEXT_PUBLIC_SITE_URL.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://shortlist-snowy.vercel.app'),
  applicationName: 'Shortliz',
  openGraph: { siteName: 'Shortliz', type: 'website' },
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0b10' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme is set by the head script before paint, so React must not
    // complain that the server rendered the element without it.
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <MotionProvider>
          {children}
          <Cursor />
        </MotionProvider>
      </body>
    </html>
  );
}
