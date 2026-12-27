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

/** Strip credentials from a URL before it goes into an error message. */
function redactUrl(url: string): string {
  return url.replace(/([?&](?:app_id|app_key|key|token|api_key)=)[^&]*/gi, '$1***');
}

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
    if (res.status === 404) throw new AtsError(`board not found: ${redactUrl(url)}`, 404, false);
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
    throw new AtsError(err instanceof Error ? redactUrl(err.message) : 'network error', undefined, true);
  } finally {
    clearTimeout(timer);
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (res.status === 404) throw new AtsError(`board not found: ${redactUrl(url)}`, 404, false);
    if (res.status === 429 || res.status >= 500) throw new AtsError(`upstream ${res.status}`, res.status, true);
    if (!res.ok) throw new AtsError(`upstream ${res.status}`, res.status, false);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AtsError) throw err;
    if (err instanceof Error && err.name === 'AbortError') throw new AtsError('timed out', undefined, true);
    throw new AtsError(err instanceof Error ? redactUrl(err.message) : 'network error', undefined, true);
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

// ---------------------------------------------------------------------------
// SmartRecruiters
// ---------------------------------------------------------------------------

interface SrListItem {
  id: string; name: string; releasedDate?: string;
  company?: { identifier?: string; name?: string };
  location?: { city?: string; region?: string; country?: string; remote?: boolean; hybrid?: boolean; fullLocation?: string };
  department?: { label?: string };
  typeOfEmployment?: { label?: string };
}
interface SrDetail extends SrListItem {
  applyUrl?: string; postingUrl?: string;
  jobAd?: { sections?: Record<string, { title?: string; text?: string } | undefined> };
}

/** Postings per SmartRecruiters board whose full description we fetch per run. */
const SR_DETAIL_CAP = 80;
const SR_PAGE = 100;
const SR_MAX_PAGES = 10;

function srWhere(l: SrListItem['location']): string | null {
  if (!l) return null;
  if (l.fullLocation) return l.fullLocation;
  const country = l.country ? (l.country.toLowerCase() === 'in' ? 'India' : l.country.toUpperCase()) : '';
  return [l.city, l.region, country].filter(Boolean).join(', ') || null;
}

/**
 * The public Posting API: a keyless list, then one call per posting for its
 * description. Big employers list thousands of roles worldwide, so the
 * descriptions fetched each run go to roles in India and remote roles first
 * (most of our users are in India), up to SR_DETAIL_CAP per board.
 */
export const smartrecruiters: Connector = {
  provider: 'smartrecruiters',
  async listJobs(slug) {
    const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings`;
    const items: SrListItem[] = [];
    for (let page = 0; page < SR_MAX_PAGES; page++) {
      const data = await getJson<{ content?: SrListItem[]; totalFound?: number }>(`${base}?limit=${SR_PAGE}&offset=${page * SR_PAGE}`);
      if (!data || !Array.isArray(data.content)) throw new AtsError(`smartrecruiters ${slug}: response has no job list`, undefined, true);
      items.push(...data.content);
      if (data.content.length < SR_PAGE || items.length >= (data.totalFound ?? 0)) break;
    }
    const india = (i: SrListItem) => (i.location?.country ?? '').toLowerCase() === 'in';
    const ranked = [...items.filter(india), ...items.filter((i) => !india(i) && i.location?.remote), ...items.filter((i) => !india(i) && !i.location?.remote)]
      .slice(0, SR_DETAIL_CAP);

    const out: NormalizedJob[] = [];
    for (let k = 0; k < ranked.length; k += 8) {
      const batch = await Promise.all(ranked.slice(k, k + 8).map(async (item) => {
        let d: SrDetail = item;
        try { d = await getJson<SrDetail>(`${base}/${encodeURIComponent(item.id)}`); } catch { /* keep the list entry */ }
        const sections = d.jobAd?.sections ?? {};
        const html = ['jobDescription', 'qualifications', 'additionalInformation']
          .map((key) => sections[key]).filter((x) => x?.text)
          .map((x) => `<h3>${x!.title ?? ''}</h3>${x!.text}`).join('\n');
        return finalize({
          provider: 'smartrecruiters',
          atsJobId: item.id,
          companyName: item.company?.name ?? slug,
          boardSlug: slug,
          title: item.name,
          descriptionHtml: html || null,
          location: srWhere(d.location ?? item.location),
          workplaceType: (d.location ?? item.location)?.remote ? 'Remote' : (d.location ?? item.location)?.hybrid ? 'Hybrid' : null,
          department: item.department?.label ?? null,
          employmentType: item.typeOfEmployment?.label ?? null,
          salaryMin: null, salaryMax: null, salaryCurrency: null,
          applyUrl: d.postingUrl ?? d.applyUrl ?? `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(item.id)}`,
          postedAt: item.releasedDate ?? null,
        });
      }));
      out.push(...batch);
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// Workable
// ---------------------------------------------------------------------------

interface WkJob {
  title: string; shortcode: string; employment_type?: string; telecommuting?: boolean;
  department?: string; url?: string; shortlink?: string; application_url?: string;
  published_on?: string; created_at?: string; country?: string; city?: string; state?: string;
  locations?: Array<{ country?: string; city?: string; region?: string; hidden?: boolean }>;
  description?: string;
}

/** Workable's public careers widget: every listed role, descriptions included. */
export const workable: Connector = {
  provider: 'workable',
  async listJobs(slug) {
    const data = await getJson<{ name?: string; jobs?: WkJob[] }>(
      `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`
    );
    return listOf(data, 'workable', slug).map((j) => {
      const places = (j.locations ?? []).filter((l) => !l.hidden)
        .map((l) => [l.city, l.region, l.country].filter(Boolean).join(', ')).filter(Boolean);
      const location = places.length ? places.join('; ') : [j.city, j.state, j.country].filter(Boolean).join(', ') || null;
      return finalize({
        provider: 'workable',
        atsJobId: j.shortcode,
        companyName: data?.name ?? slug,
        boardSlug: slug,
        title: j.title,
        descriptionHtml: j.description ?? null,
        location,
        workplaceType: j.telecommuting ? 'Remote' : null,
        department: j.department || null,
        employmentType: j.employment_type || null,
        salaryMin: null, salaryMax: null, salaryCurrency: null,
        applyUrl: j.url ?? j.shortlink ?? `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(j.shortcode)}/`,
        postedAt: j.published_on ? new Date(j.published_on).toISOString() : j.created_at ?? null,
      });
    });
  },
};

// ---------------------------------------------------------------------------
// Workday
// ---------------------------------------------------------------------------

interface WdFacetValue { descriptor?: string; id?: string; count?: number; values?: WdFacetValue[]; facetParameter?: string }
interface WdFacet { facetParameter?: string; values?: WdFacetValue[] }
interface WdPosting { title?: string; externalPath?: string; locationsText?: string; postedOn?: string; bulletFields?: string[] }
interface WdList { total?: number; jobPostings?: WdPosting[]; facets?: WdFacet[] }
interface WdDetail {
  jobPostingInfo?: {
    title?: string; jobDescription?: string; location?: string; additionalLocations?: string[];
    startDate?: string; timeType?: string; jobReqId?: string; externalUrl?: string; remoteType?: string;
    country?: { descriptor?: string };
  };
}

const WD_PAGE = 20; // Workday's own page size; larger is refused.
const WD_MAX_PAGES = 8;
const WD_DETAIL_CAP = 80;

/** Board slug "tenant|wdN|site", from https://tenant.wdN.myworkdayjobs.com/site */
export function parseWorkdaySlug(slug: string): { host: string; tenant: string; site: string } | null {
  const [tenant, wd, site] = slug.split('|');
  if (!tenant || !wd || !site || !/^wd\d+$/.test(wd)) return null;
  return { host: `https://${tenant}.${wd}.myworkdayjobs.com`, tenant, site };
}

/** The facet value that selects India, wherever the tenant keeps it. */
function indiaFacet(facets: WdFacet[] | undefined): { param: string; id: string } | null {
  const walk = (param: string, vals: WdFacetValue[] | undefined): { param: string; id: string } | null => {
    for (const v of vals ?? []) {
      if (v.id && /^india$/i.test((v.descriptor ?? '').trim())) return { param, id: v.id };
      const inner = walk(v.facetParameter ?? param, v.values);
      if (inner) return inner;
    }
    return null;
  };
  // Country facets first (locationCountry, Location_Country...), then any.
  const sorted = [...(facets ?? [])].sort((a, b) => Number(/country/i.test(b.facetParameter ?? '')) - Number(/country/i.test(a.facetParameter ?? '')));
  for (const f of sorted) {
    const hit = walk(f.facetParameter ?? '', f.values);
    if (hit?.param) return hit;
  }
  return null;
}

/** "Posted 3 Days Ago" as a date, when the detail has no start date. */
function wdPosted(text: string | undefined, now = Date.now()): string | null {
  if (!text) return null;
  if (/today/i.test(text)) return new Date(now).toISOString();
  if (/yesterday/i.test(text)) return new Date(now - 86_400_000).toISOString();
  const m = text.match(/(\d+)\+?\s*days?/i);
  return m ? new Date(now - Number(m[1]) * 86_400_000).toISOString() : null;
}

/**
 * The JSON endpoint behind every Workday career site (the one the site's own
 * search box calls). Big employers list thousands of roles worldwide, so we
 * ask for India through the site's own country filter, then read each
 * posting's description, up to WD_DETAIL_CAP per board.
 */
export const workday: Connector = {
  provider: 'workday',
  async listJobs(slug) {
    const p = parseWorkdaySlug(slug);
    if (!p) throw new AtsError(`workday ${slug}: slug must be tenant|wdN|site`, undefined, false);
    const api = `${p.host}/wday/cxs/${encodeURIComponent(p.tenant)}/${encodeURIComponent(p.site)}`;

    const first = await postJson<WdList>(`${api}/jobs`, { appliedFacets: {}, limit: WD_PAGE, offset: 0, searchText: '' });
    if (!first || !Array.isArray(first.jobPostings)) throw new AtsError(`workday ${slug}: response has no job list`, undefined, true);
    const india = indiaFacet(first.facets);
    const applied = india ? { [india.param]: [india.id] } : {};
    const searchText = india ? '' : 'India';

    const postings: WdPosting[] = [];
    for (let page = 0; page < WD_MAX_PAGES; page++) {
      const data = await postJson<WdList>(`${api}/jobs`, { appliedFacets: applied, limit: WD_PAGE, offset: page * WD_PAGE, searchText });
      if (!data || !Array.isArray(data.jobPostings)) throw new AtsError(`workday ${slug}: response has no job list`, undefined, true);
      postings.push(...data.jobPostings);
      if (data.jobPostings.length < WD_PAGE || postings.length >= (data.total ?? 0)) break;
    }

    const out: NormalizedJob[] = [];
    const picked = postings.filter((x) => x.externalPath).slice(0, WD_DETAIL_CAP);
    for (let k = 0; k < picked.length; k += 6) {
      const batch = await Promise.all(picked.slice(k, k + 6).map(async (x) => {
        let info: WdDetail['jobPostingInfo'] = {};
        try { info = (await getJson<WdDetail>(`${api}${x.externalPath}`)).jobPostingInfo ?? {}; } catch { /* list entry only */ }
        const where = [info.location ?? x.locationsText, ...(info.additionalLocations ?? [])].filter(Boolean).join('; ');
        const country = info.country?.descriptor;
        const location = where && country && !where.toLowerCase().includes(country.toLowerCase()) ? `${where}, ${country}` : where || country || null;
        return finalize({
          provider: 'workday',
          atsJobId: info.jobReqId ?? x.bulletFields?.[0] ?? x.externalPath!,
          companyName: p.tenant,
          boardSlug: slug,
          title: info.title ?? x.title ?? 'Untitled role',
          descriptionHtml: info.jobDescription ?? null,
          location,
          workplaceType: info.remoteType ?? null,
          department: null,
          employmentType: info.timeType ?? null,
          salaryMin: null, salaryMax: null, salaryCurrency: null,
          applyUrl: info.externalUrl ?? `${p.host}/en-US/${p.site}${x.externalPath}`,
          postedAt: info.startDate ? new Date(info.startDate).toISOString() : wdPosted(x.postedOn),
        });
      }));
      out.push(...batch);
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// Amazon
// ---------------------------------------------------------------------------

interface AmzJob {
  id_icims?: string; id?: string; title?: string; company_name?: string; job_path?: string;
  normalized_location?: string; location?: string; city?: string; country_code?: string;
  posted_date?: string; description?: string; basic_qualifications?: string; preferred_qualifications?: string;
  job_schedule_type?: string; business_category?: string;
}

const AMZ_PAGE = 100;
const AMZ_MAX_PAGES = 5;

/**
 * amazon.jobs' public search, the endpoint its own search page uses. The
 * board slug is the ISO-3 country to list (IND for India); newest first.
 */
export const amazon: Connector = {
  provider: 'amazon',
  async listJobs(slug) {
    const country = slug.toUpperCase();
    const jobs: AmzJob[] = [];
    for (let page = 0; page < AMZ_MAX_PAGES; page++) {
      const data = await getJson<{ hits?: number; jobs?: AmzJob[] }>(
        `https://www.amazon.jobs/en/search.json?result_limit=${AMZ_PAGE}&offset=${page * AMZ_PAGE}&sort=recent&country[]=${encodeURIComponent(country)}`
      );
      const list = listOf(data, 'amazon', slug);
      jobs.push(...list);
      if (list.length < AMZ_PAGE || jobs.length >= (data?.hits ?? 0)) break;
    }
    return jobs.filter((j) => j.title && j.job_path).map((j) => {
      const html = [j.description, j.basic_qualifications && `<h3>Basic qualifications</h3>${j.basic_qualifications}`,
        j.preferred_qualifications && `<h3>Preferred qualifications</h3>${j.preferred_qualifications}`].filter(Boolean).join('\n');
      return finalize({
        provider: 'amazon',
        atsJobId: String(j.id_icims ?? j.id ?? j.job_path),
        companyName: j.company_name || 'Amazon',
        boardSlug: slug,
        title: j.title!,
        descriptionHtml: html || null,
        location: (j.normalized_location ?? j.location ?? '').replace(/,\s*IND$/, ', India') || null,
        workplaceType: null,
        department: j.business_category ?? null,
        employmentType: j.job_schedule_type ?? null,
        salaryMin: null, salaryMax: null, salaryCurrency: null,
        applyUrl: `https://www.amazon.jobs${j.job_path}`,
        postedAt: j.posted_date && !Number.isNaN(Date.parse(j.posted_date)) ? new Date(j.posted_date).toISOString() : null,
      });
    });
  },
};

// ---------------------------------------------------------------------------
// Adzuna (licensed job feed; needs ADZUNA_APP_ID and ADZUNA_APP_KEY)
// ---------------------------------------------------------------------------

interface AdzJob {
  id?: string | number; title?: string; description?: string; created?: string; redirect_url?: string;
  company?: { display_name?: string }; location?: { display_name?: string; area?: string[] };
  salary_min?: number; salary_max?: number; salary_is_predicted?: string | number;
  contract_time?: string; contract_type?: string; category?: { label?: string };
}

const ADZ_PAGE = 50;
const ADZ_PAGES = 3;

export function adzunaConfigured(): boolean {
  return !!(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);
}

/**
 * Adzuna's official search API for India. The board slug is a category tag
 * (it-jobs, graduate-jobs...). Newest first, last week only. Each job keeps
 * its real employer in companyName; the ingest files it under that employer.
 */
export const adzuna: Connector = {
  provider: 'adzuna',
  async listJobs(slug) {
    if (!adzunaConfigured()) throw new AtsError('adzuna keys are not set', undefined, true);
    const id = encodeURIComponent(process.env.ADZUNA_APP_ID!);
    const key = encodeURIComponent(process.env.ADZUNA_APP_KEY!);
    const all: AdzJob[] = [];
    for (let page = 1; page <= ADZ_PAGES; page++) {
      const data = await getJson<{ results?: AdzJob[]; count?: number }>(
        `https://api.adzuna.com/v1/api/jobs/in/search/${page}?app_id=${id}&app_key=${key}&results_per_page=${ADZ_PAGE}&category=${encodeURIComponent(slug)}&sort_by=date&max_days_old=7&content-type=application/json`
      );
      if (!data || !Array.isArray(data.results)) throw new AtsError(`adzuna ${slug}: response has no job list`, undefined, true);
      all.push(...data.results);
      if (data.results.length < ADZ_PAGE) break;
    }
    return all.filter((j) => j.id != null && j.title && j.redirect_url).map((j) => {
      const predicted = String(j.salary_is_predicted ?? '0') === '1';
      return finalize({
        provider: 'adzuna',
        atsJobId: String(j.id),
        companyName: j.company?.display_name?.trim() || 'Company not named',
        boardSlug: slug,
        title: j.title!.replace(/<[^>]+>/g, ''),
        descriptionHtml: j.description ?? null,
        location: j.location?.display_name ? (/india/i.test(j.location.display_name) ? j.location.display_name : `${j.location.display_name}, India`) : 'India',
        workplaceType: null,
        department: j.category?.label ?? null,
        employmentType: j.contract_time === 'part_time' ? 'Part time' : j.contract_type === 'contract' ? 'Contract' : j.contract_time === 'full_time' ? 'Full time' : null,
        // Adzuna estimates some salaries; only real ones are shown.
        salaryMin: predicted ? null : j.salary_min ?? null,
        salaryMax: predicted ? null : j.salary_max ?? null,
        salaryCurrency: predicted || (!j.salary_min && !j.salary_max) ? null : 'INR',
        applyUrl: j.redirect_url!,
        postedAt: j.created ?? null,
      });
    });
  },
};

export const CONNECTORS: Record<string, Connector> = {
  greenhouse, lever, ashby, smartrecruiters, workable, workday, amazon, adzuna,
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
