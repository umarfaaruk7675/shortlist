/**
 * ATS connectors.
 *
 * Every provider here publishes a keyless, documented JSON endpoint so that
 * employers' own career pages can render. We read those and nothing else: no
 * logins, no cookies, no HTML scraping, no private postings.
 *
 * Each connector is a pure function from a board slug to normalized jobs, so
 * adding a provider is one file and one entry in the registry.
 */

import type { AtsProvider, JobDetail, NormalizedJob } from './types';
import { finalize, mapGreenhouseQuestions } from './normalize';
import { toPlainText } from '../match/keywords';

const UA = 'Shortliz/0.1 (+job aggregation; contact: support@shortlizai.com)';
// Lever's biggest boards (jobgether returns ~3,700 postings in one response)
// need longer than a typical API call before the request is worth abandoning.
const TIMEOUT_MS = 30_000;

export class AtsError extends Error {
  constructor(message: string, readonly status?: number, readonly retryable = false) {
    super(message);
    this.name = 'AtsError';
  }
}

async function getJson<T>(url: string): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': UA },
      signal: ctl.signal,
    });
    if (res.status === 404) throw new AtsError(`board not found: ${url}`, 404, false);
    // 429 and 5xx are worth another go later; a 400 never is.
    if (res.status === 429 || res.status >= 500) {
      throw new AtsError(`upstream ${res.status}`, res.status, true);
    }
    if (!res.ok) throw new AtsError(`upstream ${res.status}`, res.status, false);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AtsError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AtsError('timed out', undefined, true);
    }
    throw new AtsError(err instanceof Error ? err.message : 'network error', undefined, true);
  } finally {
    clearTimeout(timer);
  }
}

export interface Connector {
  provider: AtsProvider;
  listJobs(slug: string): Promise<NormalizedJob[]>;
  getJob?(slug: string, atsJobId: string): Promise<JobDetail>;
}

// ---------------------------------------------------------------------------
// Greenhouse
// ---------------------------------------------------------------------------

interface GhJob {
  id: number; title: string; absolute_url: string; updated_at?: string; first_published?: string;
  location?: { name?: string }; content?: string;
  departments?: Array<{ name?: string }>;
  metadata?: unknown; questions?: unknown;
}

/**
 * The job array from a board response. A missing or malformed "jobs" field is
 * a failed fetch, not an empty board: an empty board closes every posting.
 */
function listOf<T>(data: { jobs?: T[] } | null | undefined, provider: string, slug: string): T[] {
  if (!data || !Array.isArray(data.jobs)) throw new AtsError(`${provider} ${slug}: response has no job list`, undefined, true);
  return data.jobs;
}

export const greenhouse: Connector = {
  provider: 'greenhouse',
  async listJobs(slug) {
    const data = await getJson<{ jobs?: GhJob[] }>(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`
    );
    return listOf(data, 'greenhouse', slug).map((j) =>
      finalize({
        provider: 'greenhouse',
        atsJobId: String(j.id),
        companyName: slug,
        boardSlug: slug,
        title: j.title,
        // Greenhouse entity-escapes the HTML in this field.
        descriptionHtml: j.content ? decodeEntities(j.content) : null,
        location: j.location?.name ?? null,
        department: j.departments?.[0]?.name ?? null,
        employmentType: null,
        salaryMin: null, salaryMax: null, salaryCurrency: null,
        applyUrl: j.absolute_url,
        postedAt: j.first_published ?? j.updated_at ?? null,
      })
    );
  },
  async getJob(slug, atsJobId) {
    const j = await getJson<GhJob>(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(atsJobId)}?questions=true&pay_transparency=true`
    );
    const base = finalize({
      provider: 'greenhouse', atsJobId: String(j.id), companyName: slug, boardSlug: slug,
      title: j.title, descriptionHtml: j.content ? decodeEntities(j.content) : null,
      location: j.location?.name ?? null, department: j.departments?.[0]?.name ?? null,
      employmentType: null, salaryMin: null, salaryMax: null, salaryCurrency: null,
      applyUrl: j.absolute_url, postedAt: j.first_published ?? j.updated_at ?? null,
    });
    const { fields, known } = mapGreenhouseQuestions(j.questions);
    return { ...base, fields, fieldsKnown: known };
  },
};

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

// ---------------------------------------------------------------------------
// Lever
// ---------------------------------------------------------------------------

interface LvJob {
  id: string; text: string; hostedUrl: string; applyUrl?: string; createdAt?: number;
  workplaceType?: string; country?: string;
  categories?: { team?: string; location?: string; commitment?: string; department?: string };
  descriptionPlain?: string; description?: string;
  lists?: Array<{ text?: string; content?: string }>;
}

export const lever: Connector = {
  provider: 'lever',
  async listJobs(slug) {
    const data = await getJson<LvJob[]>(
      `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`
    );
    // A non-array body is not "no jobs": it must not close every posting.
    if (!Array.isArray(data)) throw new AtsError(`lever ${slug}: response is not a job list`, undefined, true);
    return data.map((j) => {
      // Lever splits requirements into `lists`; losing them would drop exactly
      // the section the match engine weighs most heavily.
      const listText = (j.lists ?? [])
        .map((l) => `\n${l.text ?? ''}\n${toPlainText(l.content ?? '')}`)
        .join('\n');
      const body = `${j.descriptionPlain ?? toPlainText(j.description ?? '')}${listText}`;
      return finalize({
        provider: 'lever',
        atsJobId: j.id,
        companyName: slug,
        boardSlug: slug,
        title: j.text,
        descriptionHtml: j.description ?? null,
        descriptionText: body.trim() || null,
        location: j.categories?.location ?? null,
        workplaceType: j.workplaceType ?? null,
        department: j.categories?.department ?? j.categories?.team ?? null,
        employmentType: j.categories?.commitment ?? null,
        salaryMin: null, salaryMax: null, salaryCurrency: null,
        applyUrl: j.applyUrl ?? j.hostedUrl,
        postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      });
    });
  },
};

// ---------------------------------------------------------------------------
// Ashby
// ---------------------------------------------------------------------------

interface AsJob {
  id: string; title: string; jobUrl?: string; applyUrl?: string; publishedAt?: string;
  location?: string; department?: string; team?: string; employmentType?: string;
  isRemote?: boolean; isListed?: boolean; workplaceType?: string; descriptionHtml?: string; descriptionPlain?: string;
  compensation?: { compensationTierSummary?: string };
  compensationTiers?: Array<{ minValue?: number; maxValue?: number; currency?: string }>;
}

export const ashby: Connector = {
  provider: 'ashby',
  async listJobs(slug) {
    const data = await getJson<{ jobs?: AsJob[] }>(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`
    );
    // Unlisted postings are meant to be reachable only by direct link.
    return listOf(data, 'ashby', slug).filter((j) => j.isListed !== false).map((j) => {
      const tier = j.compensationTiers?.[0];
      return finalize({
        provider: 'ashby',
        atsJobId: j.id,
        companyName: slug,
        boardSlug: slug,
        title: j.title,
        descriptionHtml: j.descriptionHtml ?? null,
        descriptionText: j.descriptionPlain ?? null,
        location: j.location ?? null,
        // Ashby sets isRemote for hybrid roles too; workplaceType tells them apart.
        workplaceType: j.workplaceType ?? (j.isRemote ? 'Remote' : null),
        department: j.department ?? j.team ?? null,
        employmentType: j.employmentType ?? null,
        salaryMin: tier?.minValue ?? null,
        salaryMax: tier?.maxValue ?? null,
        salaryCurrency: tier?.currency ?? null,
        applyUrl: j.applyUrl ?? j.jobUrl ?? '',
        postedAt: j.publishedAt ?? null,
      });
    });
  },
};

export const CONNECTORS: Record<string, Connector> = {
  greenhouse, lever, ashby,
};

export function connectorFor(provider: AtsProvider): Connector | null {
  return CONNECTORS[provider] ?? null;
}

/** Never let one dead board stop a whole ingest run. */
export async function listJobsSafe(
  provider: AtsProvider,
  slug: string
): Promise<{ jobs: NormalizedJob[]; error: string | null; retryable: boolean }> {
  const c = connectorFor(provider);
  if (!c) return { jobs: [], error: `no connector for ${provider}`, retryable: false };
  try {
    return { jobs: await c.listJobs(slug), error: null, retryable: false };
  } catch (err) {
    const e = err instanceof AtsError ? err : new AtsError(String(err), undefined, true);
    return { jobs: [], error: e.message, retryable: e.retryable };
  }
}
