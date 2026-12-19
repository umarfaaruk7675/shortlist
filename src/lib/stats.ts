import { unstable_cache } from 'next/cache';
import { createAdminClient } from './supabase/admin';

export interface PublicStats {
  jobs: number;
  boards: number;
  freshThisWeek: number;
  remote: number;
}

/**
 * Headline numbers for the landing page.
 *
 * Read with the service role because an anonymous visitor has no rights to the
 * jobs table — but only counts leave this function, never rows. Figures on a
 * marketing page should be the real ones, and these are recomputed on every
 * request rather than hardcoded and left to rot.
 */
async function loadPublicStats(): Promise<PublicStats | null> {
  try {
    const supabase = createAdminClient();
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();

    const [jobs, boards, fresh, remote] = await Promise.all([
      supabase.from('jobs').select('*', { count: 'exact', head: true }).is('closed_at', null),
      supabase.from('companies').select('*', { count: 'exact', head: true }).eq('active', true),
      supabase.from('jobs').select('*', { count: 'exact', head: true }).gte('posted_at', weekAgo).is('closed_at', null),
      supabase.from('jobs').select('*', { count: 'exact', head: true }).eq('is_remote', true).is('closed_at', null),
    ]);

    return {
      jobs: jobs.count ?? 0,
      boards: boards.count ?? 0,
      freshThisWeek: fresh.count ?? 0,
      remote: remote.count ?? 0,
    };
  } catch (err) {
    // The landing page must render even with no database — it is the one page
    // that has to work when everything else is broken.
    console.error('stats unavailable', err);
    return null;
  }
}

/** Cached for 10 minutes: four count queries on every visit is what made the landing page slow. */
export const getPublicStats = unstable_cache(loadPublicStats, ['public-stats'], { revalidate: 600 });
