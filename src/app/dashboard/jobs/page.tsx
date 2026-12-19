import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { MatchCard, type MatchCardData } from '@/components/MatchCard';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

interface JobRow {
  id: string; title: string; location: string | null; is_remote: boolean;
  apply_url: string; posted_at: string | null; department: string | null;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null;
  companies: { name: string } | null;
}

const TONE = ['t-violet', 't-mint', 't-blush', 't-sand'];

function ago(iso: string | null) {
  if (!iso) return 'date unknown';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h} hours ago`;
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
  const { data: { user } } = await supabase.auth.getUser();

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
      <form className="searchbar" action="/dashboard/jobs" method="get">
        <input className="searchbox" type="text" name="q" defaultValue={q} placeholder="Search by title or keyword…" />
        <select name="days" defaultValue={String(days)}>
          <option value="0">Any time</option>
          <option value="3">Last 3 days</option>
          <option value="7">Last week</option>
          <option value="30">Last month</option>
        </select>
        <label className="chk">
          <input type="checkbox" name="remote" value="1" defaultChecked={remoteOnly} />
          Remote only
        </label>
        <button className="btn-pill solid" type="submit">Search</button>
      </form>

      <div className="sechead">
        <h2>{q ? `“${q}”` : 'All open roles'}</h2>
        <span className="sechead-n">
          {total.toLocaleString()} live · page {page} of {lastPage.toLocaleString()}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="emptybox">
          <b>Nothing matches that.</b>
          <span>Try a broader title, a longer time window, or turn off remote-only.</span>
        </div>
      ) : (
        <div className="jgrid">
          {rows.map((j, i) => {
            const company = j.companies?.name ?? 'Unknown';
            const pay = money(j.salary_min, j.salary_max, j.salary_currency);
            const scored = scores.get(j.id);

            // A scored job gets the interactive card, so save and pass work.
            if (scored) {
              const card: MatchCardData = {
                id: scored.id,
                score: scored.score,
                title: j.title,
                company,
                place: j.location ?? '',
                posted: ago(j.posted_at),
                applyUrl: j.apply_url,
                remote: j.is_remote,
                saved: scored.saved,
                covered: [],
                missing: [],
              };
              return <MatchCard key={j.id} m={card} index={i} threshold={threshold} />;
            }

            // Unscored: the same card without the buttons that need a match row.
            return (
              <article className={`jcard ${TONE[i % TONE.length]}`} key={j.id}>
                <div className="jcard-top">
                  <span className="jcard-place">{j.is_remote ? 'Remote' : j.location ?? '—'}</span>
                  <span className="jcard-ring dim"><b>—</b><small>unscored</small></span>
                </div>
                <div className="jcard-when">{ago(j.posted_at)}{pay ? ` · ${pay}` : ''}</div>
                <h3 className="jcard-title">{j.title}</h3>
                {j.department && <div className="jcard-dept">{j.department}</div>}
                <div className="jcard-foot">
                  <span className="jcard-co">{company}</span>
                  <span className="jcard-acts">
                    <a className="mini go" href={j.apply_url} target="_blank" rel="noopener noreferrer nofollow">Apply ↗</a>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="pager">
        {page > 1
          ? <Link className="mini" href={link({ page: String(page - 1) })}>← Previous</Link>
          : <span className="mini" aria-disabled style={{ opacity: .4 }}>← Previous</span>}
        <span className="pagenum">
          {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, total).toLocaleString()} of {total.toLocaleString()}
        </span>
        {page < lastPage
          ? <Link className="mini" href={link({ page: String(page + 1) })}>Next →</Link>
          : <span className="mini" aria-disabled style={{ opacity: .4 }}>Next →</span>}
      </div>

      <p className="foot-note">
        Every link goes to the employer&apos;s own application form, never a job board.
        A role shows <em>unscored</em> until the next scoring run has compared it with your résumé.
      </p>
    </>
  );
}
