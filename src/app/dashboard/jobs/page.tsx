import Link from 'next/link';
import { ArrowLeft, ArrowRight, Search, SearchX } from 'lucide-react';
import { createClient, getUser } from '@/lib/supabase/server';
import { MatchCard, type MatchCardData } from '@/components/MatchCard';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

interface JobRow {
  id: string; title: string; location: string | null; is_remote: boolean;
  apply_url: string; posted_at: string | null; department: string | null;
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
  searchParams: Promise<{ q?: string; remote?: string; days?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const remoteOnly = sp.remote === '1';
  const days = Math.min(90, Math.max(0, Number(sp.days ?? '0') || 0));
  const page = Math.max(1, Number(sp.page ?? '1') || 1);
  const from = (page - 1) * PAGE_SIZE;

  const supabase = await createClient();
  const user = await getUser();

  let query = supabase
    .from('jobs')
    .select('id, title, location, is_remote, apply_url, posted_at, department, salary_min, salary_max, salary_currency, companies(name)', { count: 'estimated' })
    .is('closed_at', null);

  if (q) query = query.ilike('title', `%${q}%`);
  if (remoteOnly) query = query.eq('is_remote', true);
  if (days > 0) query = query.gte('posted_at', new Date(Date.now() - days * 86_400_000).toISOString());

  const { data, count } = await query
    .order('posted_at', { ascending: false, nullsFirst: false })
    .range(from, from + PAGE_SIZE - 1)
    .returns<JobRow[]>();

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

  const { data: prefs } = user
    ? await supabase.from('user_preferences').select('min_match_score').eq('user_id', user.id).maybeSingle()
    : { data: null };
  const threshold = prefs?.min_match_score ?? 80;

  const link = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q, remote: remoteOnly ? '1' : undefined, days: days ? String(days) : undefined, ...over };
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
        <button className="btn btn-primary" type="submit">Search</button>
      </form>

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
