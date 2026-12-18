import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface MatchRow {
  id: string;
  score: number;
  status: string;
  gaps: string[];
  breakdown: Record<string, unknown> & { covered?: string[]; missing?: string[] };
  jobs: {
    title: string; location: string | null; is_remote: boolean;
    apply_url: string; posted_at: string | null;
    companies: { name: string } | null;
  } | null;
}

function initials(name: string) {
  return name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '··';
}

function ago(iso: string | null) {
  if (!iso) return 'recently';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default async function Dashboard() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: matches }, { data: prefs }, { count: todayCount }, { count: sentCount }] = await Promise.all([
    supabase
      .from('matches')
      .select('id, score, status, gaps, breakdown, jobs(title, location, is_remote, apply_url, posted_at, companies(name))')
      .order('score', { ascending: false })
      .limit(25)
      .returns<MatchRow[]>(),
    supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle(),
    supabase
      .from('applications')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'submitted')
      .gte('submitted_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
    supabase.from('applications').select('*', { count: 'exact', head: true }).eq('status', 'submitted'),
  ]);

  const rows = matches ?? [];
  const cap = prefs?.daily_cap ?? 20;
  const threshold = prefs?.min_match_score ?? 80;
  const above = rows.filter((m) => m.score >= threshold).length;
  const heldCount = rows.filter((m) => m.status === 'held').length;

  return (
    <>
      <div className="mh">
        <div>
          <h1>Your matches</h1>
          <p>
            {prefs?.auto_apply ? 'Auto-apply is on' : 'Auto-apply is off'} · {todayCount ?? 0} of {cap} today · threshold {threshold}
          </p>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <div className="k">Applied today</div>
          <div className="v">{todayCount ?? 0}<small>/{cap}</small></div>
          <div className="bar"><i style={{ width: `${Math.min(100, ((todayCount ?? 0) / Math.max(1, cap)) * 100)}%` }} /></div>
        </div>
        <div className="stat"><div className="k">Matches</div><div className="v">{rows.length}</div><div className="d up">{above} above threshold</div></div>
        <div className="stat"><div className="k">Held for you</div><div className="v">{heldCount}</div><div className="d am">{heldCount ? 'needs a decision' : 'nothing waiting'}</div></div>
        <div className="stat"><div className="k">Total sent</div><div className="v">{sentCount ?? 0}</div><div className="d">all time</div></div>
      </div>

      <div className="card">
        <div className="ch"><h2>Top matches</h2><span>{rows.length} SCORED</span></div>

        {rows.length === 0 && (
          <div className="empty">
            No matches yet. Add your résumé and search filters in{' '}
            <a href="/dashboard/settings" style={{ color: 'var(--accent)' }}>Résumé &amp; filters</a>,
            then the next scoring run will fill this in.
          </div>
        )}

        {rows.map((m) => {
          const job = m.jobs;
          if (!job) return null;
          const company = job.companies?.name ?? 'Unknown';
          const covered = Array.isArray(m.breakdown?.covered) ? m.breakdown.covered : [];
          const missing = Array.isArray(m.breakdown?.missing) ? m.breakdown.missing : [];
          return (
            <div className="job" key={m.id}>
              <div className="jt">
                <span className="lg">{initials(company)}</span>
                <span className="jm">
                  <b>{job.title}</b>
                  <span>{company} · {job.is_remote ? 'Remote' : job.location ?? '—'} · posted {ago(job.posted_at)}</span>
                </span>
                <span className="ring">
                  <span className={`nm ${m.score >= threshold ? 'hi' : 'md'}`}>{m.score}</span><br />
                  <span className="lb">MATCH</span>
                </span>
              </div>

              {(covered.length > 0 || missing.length > 0) && (
                <div className="kws">
                  {covered.slice(0, 10).map((k) => <span className="kw kw-y" key={`y${k}`}>{k}</span>)}
                  {missing.slice(0, 6).map((k) => <span className="kw kw-n" key={`n${k}`}>{k}</span>)}
                </div>
              )}

              {m.gaps?.length > 0 && (
                <div className="gap">
                  <b>Held — {m.gaps.length} {m.gaps.length === 1 ? 'reason' : 'reasons'}</b>
                  {m.gaps.slice(0, 3).join('. ')}.
                </div>
              )}

              <div className="jact">
                <a className="mini" href={job.apply_url} target="_blank" rel="noopener noreferrer nofollow">
                  Open posting
                </a>
                <span className="mini" style={{ cursor: 'default' }}>
                  {m.status === 'applied' ? 'Applied' : m.status === 'queued' ? 'Queued' : m.status === 'held' ? 'Held' : 'Scored'}
                </span>
              </div>
            </div>
          );
        })}

        {rows.length > 0 && (
          <div className="cap">Keywords shown in the posting&apos;s own spelling. Green = evidenced in your résumé.</div>
        )}
      </div>
    </>
  );
}
