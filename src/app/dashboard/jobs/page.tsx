import Link from 'next/link';
import { ArrowLeft, ArrowRight, Globe, MapPin, Search, SearchX, SlidersHorizontal } from 'lucide-react';
import { countryFilter, describeCountries } from '@/lib/geo';
import { entryMode, SENIOR_TITLE_PATTERN } from '@/lib/match/fit';
import { rolePlan } from '@/lib/match/roles';
import { AutoApplyForm } from '@/components/AutoApplyForm';
import { prefSeed } from '@/lib/pref-seed';
import { createClient, getUser } from '@/lib/supabase/server';
import { MatchCard, type MatchCardData } from '@/components/MatchCard';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

interface JobRow {
  id: string; title: string; location: string | null; is_remote: boolean;
  apply_url: string; posted_at: string | null; department: string | null; provider?: string | null;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null;
  companies: { name: string } | null;
}

function ago(iso: string | null) {
  if (!iso) return 'date unknown';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function money(min: number | null, max: number | null, cur: string | null) {
  if (!min && !max) return null;
  const f = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  const c = cur ?? '';
  if (min && max) return `${c} ${f(min)}–${f(max)}`.trim();
  return `${c} ${f((min ?? max)!)}`.trim();
}

export default async function Jobs({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; remote?: string; days?: string; page?: string; where?: string; scope?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const remoteOnly = sp.remote === '1';
  const days = Math.min(90, Math.max(0, Number(sp.days ?? '0') || 0));
  const page = Math.max(1, Number(sp.page ?? '1') || 1);
  const everywhere = sp.where === 'all';
  const allRoles = sp.scope === 'all';
  const from = (page - 1) * PAGE_SIZE;

  const supabase = await createClient();
  const user = await getUser();

  // The user's countries: the ones they said they would work in, or failing
  // that the country they live in. Jobs default to those plus remote roles
  // open to them, so nobody has to scroll past roles they cannot take.
  const [{ data: prefs }, { data: profile }] = user
    ? await Promise.all([
        supabase.from('user_preferences').select('*').eq('user_id', user.id).maybeSingle(),
        supabase.from('profiles').select('country').eq('id', user.id).maybeSingle(),
      ])
    : [{ data: null }, { data: null }];
  const threshold = prefs?.min_match_score ?? 80;
  const mine: string[] = (prefs?.regions?.length ? prefs.regions : profile?.country ? [profile.country] : []) as string[];
  const geo = everywhere ? null : countryFilter(mine);
  const levels: string[] = (prefs?.levels as string[] | null) ?? [];
  const entryOnly = levels.length > 0 && entryMode(levels, null);
  // Roles that fit the titles the user is looking for. A search box query
  // or "All jobs" shows everything instead.
  const plan = rolePlan((prefs?.titles as string[] | null) ?? []);
  const useRoles = !!plan && !q && !allRoles;
  let roleRe: string | null = useRoles ? plan!.exact : null;

  const build = (withGeo: boolean, withYears = true) => {
    let query = supabase
      .from('jobs')
      .select('id, title, location, is_remote, apply_url, posted_at, department, salary_min, salary_max, salary_currency, provider, companies(name)', { count: 'estimated' })
      .is('closed_at', null);
    if (q) query = query.ilike('title', `%${q}%`);
    if (roleRe) query = query.filter('title', 'imatch', roleRe);
    if (roleRe && plan?.exclude) query = query.not('title', 'imatch', plan.exclude);
    if (remoteOnly) query = query.eq('is_remote', true);
    // Users who asked for internship / entry roles do not see senior titles.
    if (entryOnly) query = query.not('title', 'imatch', SENIOR_TITLE_PATTERN);
    // ...nor postings that ask for more than a year of experience.
    if (entryOnly && withYears) query = query.or('years_required.is.null,years_required.lte.1');
    // Server component, rendered per request: reading the clock here is intended.
    // eslint-disable-next-line react-hooks/purity
    if (days > 0) query = query.gte('posted_at', new Date(Date.now() - days * 86_400_000).toISOString());
    if (withGeo && geo) query = query.or(geo);
    return query
      .order('posted_at', { ascending: false, nullsFirst: false })
      .range(from, from + PAGE_SIZE - 1)
      .returns<JobRow[]>();
  };

  let { data, count, error } = await build(true);
  // Few roles that fit exactly: take in similar ones too, so the page is
  // never nearly empty. The total decides, so every page agrees.
  let widened = false;
  if (useRoles && !error && (count ?? 0) < 30) {
    roleRe = plan!.wide; widened = true;
    ({ data, count, error } = await build(true));
  }
  // Before migration 0014 there is no years_required column.
  let yearsApplied = entryOnly;
  if (error && /years_required/.test(error.message)) {
    ({ data, count, error } = await build(true, false));
    yearsApplied = false;
  }
  let geoApplied = Boolean(geo);
  if (error && geo) {
    // Never leave the page empty because the location filter misbehaved:
    // log it and show every location instead.
    console.error('jobs country filter failed', error.message);
    ({ data, count, error } = await build(false, yearsApplied));
    geoApplied = false;
  }

  const rows = data ?? [];
  const total = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Scores for this page only — a join over the whole catalogue would be
  // pointless work when 24 rows are on screen.
  const scores = new Map<string, { id: string; score: number; saved: boolean }>();
  if (user && rows.length) {
    const { data: ms } = await supabase
      .from('matches')
      .select('id, job_id, score, saved')
      .eq('user_id', user.id)
      .in('job_id', rows.map((r) => r.id));
    for (const m of ms ?? []) scores.set(m.job_id, { id: m.id, score: m.score, saved: m.saved });
  }


  const link = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q, remote: remoteOnly ? '1' : undefined, days: days ? String(days) : undefined, where: everywhere ? 'all' : undefined, scope: allRoles ? 'all' : undefined, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v));
    const s = p.toString();
    return `/dashboard/jobs${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{q ? <>Results for &ldquo;{q}&rdquo;</> : 'Browse jobs'}</h1>
          <p>{total.toLocaleString()} live roles · page {page} of {lastPage.toLocaleString()}</p>
        </div>
      </div>

      <details className="prefs-panel" id="preferences" open={(prefs?.titles ?? []).length === 0 ? true : undefined}>
        <summary><SlidersHorizontal /> Job preferences <span className="dim">{prefSummary(prefs) || 'titles, countries, level, companies to skip'}</span></summary>
        <div className="prefs-body"><AutoApplyForm seed={prefSeed(prefs)} mode="search" /></div>
      </details>

      <form className="search" action="/dashboard/jobs" method="get" role="search">
        <label className="search-q">
          <Search aria-hidden="true" />
          <input type="text" name="q" defaultValue={q} placeholder="Search by title or keyword" aria-label="Search jobs" />
        </label>
        <select name="days" defaultValue={String(days)} aria-label="Posted within" className="input" style={{ width: 'auto' }}>
          <option value="0">Any time</option>
          <option value="3">Last 3 days</option>
          <option value="7">Last week</option>
          <option value="30">Last month</option>
        </select>
        <label className="check">
          <input type="checkbox" name="remote" value="1" defaultChecked={remoteOnly} />
          Remote only
        </label>
        {everywhere && <input type="hidden" name="where" value="all" />}
        <button className="btn btn-primary" type="submit">Search</button>
      </form>

      {mine.length > 0 && (
        <div className="scope">
          {geoApplied ? (
            <>
              <MapPin />
              <span>Showing jobs in <b>{describeCountries(mine)}</b> and remote roles open to you.</span>
              <Link href={link({ where: 'all', page: undefined })}>Show all locations</Link>
            </>
          ) : (
            <>
              <Globe />
              <span>Showing jobs in every location.</span>
              <Link href={link({ where: undefined, page: undefined })}>Only {describeCountries(mine)} and remote</Link>
            </>
          )}
          <a href="#preferences" className="muted">Change countries</a>
        </div>
      )}

      {plan && !q && (
        <div className="scope role-scope">
          <div className="seg" role="group" aria-label="Which roles">
            <Link className={!allRoles ? 'on' : ''} href={link({ scope: undefined, page: undefined })}>For your profile</Link>
            <Link className={allRoles ? 'on' : ''} href={link({ scope: 'all', page: undefined })}>All jobs</Link>
          </div>
          {!allRoles && (
            <span>
              {widened
                ? <>Few <b>{plan.exactLabels.join(', ') || (prefs?.titles as string[]).join(', ')}</b> roles right now, so similar ones are included{plan.nearLabels.length ? <>: {plan.nearLabels.join(', ')}</> : null}.</>
                : <>Showing <b>{plan.exactLabels.join(', ') || (prefs?.titles as string[]).join(', ')}</b> roles that fit what you are looking for.</>}
            </span>
          )}
          <a href="#preferences" className="muted">Change job titles</a>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><SearchX /></div>
          <b>Nothing matches that</b>
          <span>Try a broader title, a longer time window, or turn off remote only.</span>
        </div>
      ) : (
        <div className="jgrid">
          {rows.map((j, i) => {
            const scored = scores.get(j.id);
            const pay = money(j.salary_min, j.salary_max, j.salary_currency);
            const card: MatchCardData = {
              id: scored?.id ?? null,
              jobId: j.id,
              score: scored?.score ?? null,
              title: j.title,
              company: j.companies?.name ?? 'Unknown company',
              place: j.location ?? '',
              posted: ago(j.posted_at),
              applyUrl: j.apply_url,
              remote: j.is_remote,
              saved: scored?.saved ?? false,
              covered: [],
              missing: [],
              extra: [j.department, pay].filter(Boolean).join(' · ') || null,
              badge: j.provider === 'direct' ? 'Verified employer' : j.provider === 'adzuna' ? 'via Adzuna' : null,
            };
            return <MatchCard key={j.id} m={card} index={i} threshold={threshold} />;
          })}
        </div>
      )}

      {total > 0 && (
        <nav className="pager" aria-label="Pages">
          <Link className={`btn btn-ghost btn-sm${page > 1 ? '' : ' disabled'}`} href={link({ page: String(page - 1) })} aria-disabled={page <= 1}>
            <ArrowLeft /> Previous
          </Link>
          <span className="num">
            {((page - 1) * PAGE_SIZE + 1).toLocaleString()}&ndash;{Math.min(page * PAGE_SIZE, total).toLocaleString()} of {total.toLocaleString()}
          </span>
          <Link className={`btn btn-ghost btn-sm${page < lastPage ? '' : ' disabled'}`} href={link({ page: String(page + 1) })} aria-disabled={page >= lastPage}>
            Next <ArrowRight />
          </Link>
        </nav>
      )}

      <p className="page-note">
        Every link goes to the employer&apos;s own application form, never a job board.
        A role shows <em>new</em> until the next scoring run has compared it with your resume.
      </p>
    </>
  );
}

const LEVEL_NAMES: Record<string, string> = { internship: 'Internship', entry: 'Entry level', mid: 'Mid level', experienced: 'Experienced' };

/** One line of what is saved, shown on the closed preferences panel. */
function prefSummary(p: Record<string, unknown> | null | undefined): string {
  const seed = prefSeed(p);
  const parts = [
    seed.titles.slice(0, 3).join(', ') + (seed.titles.length > 3 ? ` +${seed.titles.length - 3}` : ''),
    seed.regions.slice(0, 3).join(', ') + (seed.regions.length > 3 ? ` +${seed.regions.length - 3}` : ''),
    seed.levels.map((l) => LEVEL_NAMES[l] ?? l).join(', '),
    seed.remoteOnly ? 'Remote only' : '',
  ];
  return parts.filter(Boolean).join(' · ');
}
