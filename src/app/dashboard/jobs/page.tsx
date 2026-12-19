import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

interface JobRow {
  id: string; title: string; location: string | null; is_remote: boolean;
  apply_url: string; posted_at: string | null; department: string | null;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null;
  companies: { name: string } | null;
}

function initials(name: string) {
  return name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2)
    .map((w) => w[0]!.toUpperCase()).join('') || '··';
}

function ago(iso: string | null) {
  if (!iso) return '—';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d}d ago`;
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

  let query = supabase
    .from('jobs')
    .select('id, title, location, is_remote, apply_url, posted_at, department, salary_min, salary_max, salary_currency, companies(name)', { count: 'estimated' })
    .is('closed_at', null);

  if (q) query = query.ilike('title', `%${q}%`);
  if (remoteOnly) query = query.eq('is_remote', true);
  if (days > 0) {
    query = query.gte('posted_at', new Date(Date.now() - days * 86_400_000).toISOString());
  }

  const { data, count } = await query
    .order('posted_at', { ascending: false, nullsFirst: false })
    .range(from, from + PAGE_SIZE - 1)
    .returns<JobRow[]>();

  const rows = data ?? [];
  const total = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const link = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q, remote: remoteOnly ? '1' : undefined, days: days ? String(days) : undefined, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v));
    const s = p.toString();
    return `/dashboard/jobs${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <div className="mh">
        <div>
          <h1>Browse jobs</h1>
          <p>{total.toLocaleString()} open roles pulled straight from company career pages</p>
        </div>
      </div>

      <form className="card" style={{ marginBottom: 15, padding: 15 }} action="/dashboard/jobs" method="get">
        <div className="jobsearch">
          <input type="text" name="q" defaultValue={q} placeholder="Search job titles — qa, sdet, data analyst…" />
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
          <button className="btn b-acc" type="submit">Search</button>
        </div>
      </form>

      <div className="card">
        <div className="ch">
          <h2>{q ? `“${q}”` : 'All roles'}</h2>
          <span>PAGE {page} OF {lastPage.toLocaleString()}</span>
        </div>

        {rows.length === 0 && (
          <div className="empty">
            Nothing matches that. Try a broader title, or clear the filters.
          </div>
        )}

        {rows.map((j) => {
          const company = j.companies?.name ?? 'Unknown';
          const pay = money(j.salary_min, j.salary_max, j.salary_currency);
          return (
            <div className="job" key={j.id}>
              <div className="jt">
                <span className="lg">{initials(company)}</span>
                <span className="jm">
                  <b>{j.title}</b>
                  <span>
                    {company} · {j.is_remote ? 'Remote' : j.location ?? '—'}
                    {j.department ? ` · ${j.department}` : ''}
                    {pay ? ` · ${pay}` : ''}
                  </span>
                </span>
                <span className="ring">
                  <span className="lb">{ago(j.posted_at).toUpperCase()}</span>
                </span>
              </div>
              <div className="jact">
                <a className="mini go" href={j.apply_url} target="_blank" rel="noopener noreferrer nofollow">
                  Apply on {company}
                </a>
              </div>
            </div>
          );
        })}

        <div className="pager">
          {page > 1
            ? <Link className="mini" href={link({ page: String(page - 1) })}>← Previous</Link>
            : <span className="mini" aria-disabled style={{ opacity: .4 }}>← Previous</span>}
          <span className="pagenum">{((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, total).toLocaleString()} of {total.toLocaleString()}</span>
          {page < lastPage
            ? <Link className="mini" href={link({ page: String(page + 1) })}>Next →</Link>
            : <span className="mini" aria-disabled style={{ opacity: .4 }}>Next →</span>}
        </div>
      </div>

      <p className="hint" style={{ marginTop: 14 }}>
        Every link goes to the employer&apos;s own application form, not a job board.
        Add your résumé in <Link href="/dashboard/settings" style={{ color: 'var(--accent)' }}>Résumé &amp; filters</Link> to
        have these scored against your experience.
      </p>
    </>
  );
}
