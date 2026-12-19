import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { MatchCard, type MatchCardData } from '@/components/MatchCard';

export const dynamic = 'force-dynamic';

interface MatchRow {
  id: string;
  score: number;
  status: string;
  saved: boolean;
  breakdown: Record<string, unknown> & { covered?: string[]; missing?: string[] };
  jobs: {
    title: string; location: string | null; is_remote: boolean;
    apply_url: string; posted_at: string | null;
    companies: { name: string } | null;
  } | null;
}

interface AppRow {
  id: string;
  status: string;
  queued_at: string;
  submitted_at: string | null;
  last_error: string | null;
  needs_human_reason: string | null;
  jobs: { title: string; companies: { name: string } | null } | null;
  resumes: { label: string } | null;
}

const FILTERS = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'submitted', label: 'Submitted', match: (s: string) => s === 'submitted' },
  { id: 'inflight', label: 'In flight', match: (s: string) => s === 'queued' || s === 'running' },
  { id: 'needsyou', label: 'Needs you', match: (s: string) => s === 'needs_human' },
  { id: 'failed', label: 'Failed', match: (s: string) => s === 'failed' },
  { id: 'skipped', label: 'Skipped', match: (s: string) => s === 'abandoned' },
];

function ago(iso: string | null) {
  if (!iso) return 'recently';
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h} hours ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function short(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'all' } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: matches }, { data: prefs }, { data: apps }, { count: resumeCount }] = await Promise.all([
    supabase
      .from('matches')
      .select('id, score, status, saved, breakdown, jobs(title, location, is_remote, apply_url, posted_at, companies(name))')
      .neq('status', 'dismissed')
      .order('score', { ascending: false })
      .limit(8)
      .returns<MatchRow[]>(),
    supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle(),
    supabase
      .from('applications')
      .select('id, status, queued_at, submitted_at, last_error, needs_human_reason, jobs(title, companies(name)), resumes(label)')
      .order('queued_at', { ascending: false })
      .limit(100)
      .returns<AppRow[]>(),
    supabase.from('resumes').select('*', { count: 'exact', head: true }).eq('user_id', user!.id),
  ]);

  const rows = matches ?? [];
  const threshold = prefs?.min_match_score ?? 80;
  const allApps = apps ?? [];
  const active = FILTERS.find((f) => f.id === status) ?? FILTERS[0]!;
  const shown = allApps.filter((a) => active.match(a.status));

  const cards: MatchCardData[] = rows.map((m) => ({
    id: m.id,
    score: m.score,
    title: m.jobs?.title ?? 'Untitled role',
    company: m.jobs?.companies?.name ?? 'Unknown',
    place: m.jobs?.location ?? '',
    posted: ago(m.jobs?.posted_at ?? null),
    applyUrl: m.jobs?.apply_url ?? '#',
    remote: m.jobs?.is_remote ?? false,
    saved: m.saved ?? false,
    covered: Array.isArray(m.breakdown?.covered) ? m.breakdown.covered : [],
    missing: Array.isArray(m.breakdown?.missing) ? m.breakdown.missing : [],
  }));

  const titles = prefs?.titles ?? [];
  const regions = prefs?.regions ?? [];
  const levels: string[] = prefs?.levels ?? [];

  return (
    <>
      <div className="filters">
        {regions.length > 0 && <span className="fpill on">Where · {regions.join(', ')}</span>}
        {levels.length > 0 && <span className="fpill on">Level · {levels.join(', ')}</span>}
        {titles.slice(0, 3).map((t: string) => <span className="fpill" key={t}>{t}</span>)}
        {prefs?.remote_only && <span className="fpill">Remote only</span>}
        <span className="fpill">Match ≥ {threshold}</span>
        <Link className="fpill link" href="/dashboard/auto">Change filters</Link>
      </div>

      {(resumeCount ?? 0) === 0 && (
        <div className="notice">
          <div>
            <b>No resume on file</b>
            <span>Nothing can be scored or applied to until there is one. It takes about a minute.</span>
          </div>
          <Link className="btn-pill solid" href="/onboarding">Add it</Link>
        </div>
      )}

      <div className="sechead">
        <h2>Top job matches</h2>
        <Link className="mini" href="/dashboard/jobs">Browse all jobs →</Link>
      </div>

      {cards.length === 0 ? (
        <div className="emptybox">
          <b>Nothing scored yet.</b>
          <span>
            Scoring runs after each job ingest. Once your resume is saved and the next run finishes,
            your matches appear here, best first.
          </span>
        </div>
      ) : (
        <div className="jgrid">
          {cards.map((c, i) => <MatchCard key={c.id} m={c} index={i} threshold={threshold} />)}
        </div>
      )}

      <div className="sechead" style={{ marginTop: 30 }}>
        <h2>All applications</h2>
        <Link className="mini" href="/dashboard/applications">Open tracker →</Link>
      </div>

      <div className="card">
        <div className="tabrow">
          {FILTERS.map((f) => {
            const n = allApps.filter((a) => f.match(a.status)).length;
            return (
              <Link
                key={f.id}
                href={f.id === 'all' ? '/dashboard' : `/dashboard?status=${f.id}`}
                className={`tabchip${f.id === active.id ? ' on' : ''}`}
              >
                {f.label} <em>{n}</em>
              </Link>
            );
          })}
        </div>

        <table className="tbl">
          <thead>
            <tr><th>Company</th><th>Role</th><th>Resume</th><th>Status</th><th>Applied</th></tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={5} className="tbl-empty">No applications match this filter.</td></tr>
            )}
            {shown.map((a) => (
              <tr key={a.id}>
                <td><b>{a.jobs?.companies?.name ?? '—'}</b></td>
                <td className="tbl-dim">{a.jobs?.title ?? '—'}</td>
                <td className="tbl-dim">{a.resumes?.label ?? 'Default'}</td>
                <td><span className={`badge b-${a.status}`}>{a.status.replace('_', ' ')}</span></td>
                <td className="tbl-dim">{short(a.submitted_at ?? a.queued_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="foot-note">
        Shortlist does not submit applications for you yet — the apply worker is not built.
        Every button above opens the employer&apos;s own posting, and the table fills in once
        submitting is live.
      </p>
    </>
  );
}
