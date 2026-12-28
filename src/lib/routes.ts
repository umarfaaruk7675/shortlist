/**
 * Every address is private unless it is listed here. The proxy checks this
 * before anything else runs, so a new page or API route is closed until
 * someone decides otherwise. Routes still check the user themselves as well.
 */
const PUBLIC = new Set([
  '/',
  '/login',
  '/privacy',
  '/terms',
  '/post-job',
  '/auth/callback',
  '/auth/signout',
  // Reading a resume before signing up. Rate limited, stores nothing.
  '/api/resume/preview',
  // Employers posting a job. Rate limited, proved by an emailed code.
  '/api/post-job',
  '/api/post-job/verify',
  // Scheduled jobs. No user: they demand CRON_SECRET instead.
  '/api/cron/ingest',
  '/api/cron/match',
]);

export function isPublic(path: string): boolean {
  return PUBLIC.has(path.length > 1 ? path.replace(/\/+$/, '') : path);
}
