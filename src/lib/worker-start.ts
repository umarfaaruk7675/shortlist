import { rateLimit } from './ratelimit';

/**
 * Start a background job now instead of at its next scheduled slot, which
 * GitHub can delay by hours. Needs GITHUB_DISPATCH_TOKEN: a token allowed to
 * run this repository's workflows and nothing else. Without it the schedule
 * still does the work, only later.
 */
export async function startWorkflow(file: 'apply-worker.yml' | 'refresh-jobs.yml'): Promise<boolean> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO || 'umarfaaruk7675/shortlist';
  if (!token) return false;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${file}/dispatches`, {
      method: 'POST', signal: AbortSignal.timeout(8_000),
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'shortliz' },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (res.status === 204) return true;
    console.error(`starting ${file} failed`, res.status);
  } catch (err) {
    console.error(`starting ${file} failed`, err instanceof Error ? err.name : 'unknown');
  }
  return false;
}

/** New jobs for whoever is here: at most one refresh in any three hours, started by the first visitor. */
export async function refreshIfDue(): Promise<void> {
  if (!process.env.GITHUB_DISPATCH_TOKEN) return;
  const { allowed } = await rateLimit('start:refresh-jobs', 1, 3 * 3600);
  if (allowed) await startWorkflow('refresh-jobs.yml');
}
