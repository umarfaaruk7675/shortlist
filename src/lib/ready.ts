import { AUTO_APPLY_PROVIDERS } from '@/lib/match/run';

interface Waiting { status: string; submit_attempted_at: string | null; needs_human_reason: string | null; jobs: { provider?: string; closed_at?: string | null } | null }

/**
 * Applications the user can send from their browser now: the form is one we
 * fill, the job is open, and it cannot already be with the employer.
 */
export function readyToSend(a: Waiting): boolean {
  return ['queued', 'needs_human'].includes(a.status) && !a.submit_attempted_at && !!a.jobs && !a.jobs.closed_at
    && AUTO_APPLY_PROVIDERS.has(String(a.jobs.provider))
    && !/own site|cannot fill|sign in to an account|No resume|letters our PDF/i.test(a.needs_human_reason ?? '');
}
