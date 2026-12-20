import type { MetadataRoute } from 'next';

/** Search engines may list the public pages; the app itself stays out. */
export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://shortlist-snowy.vercel.app';
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/onboarding', '/api', '/auth'] }],
    host: base,
  };
}
