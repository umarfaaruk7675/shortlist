import Link from 'next/link';
import { ArrowRight, MapPin, SlidersHorizontal, Sparkles } from 'lucide-react';
import { FadeIn } from '@/components/motion';
import { jobFitsCountries } from '@/lib/geo';
import { fitsExperience } from '@/lib/match/fit';
import { createClient, getUser } from '@/lib/supabase/server';
import { MatchCard, type MatchCardData } from '@/components/MatchCard';

export const dynamic = 'force-dynamic';

interface MatchRow {
  id: string;
  job_id: string;
  score: number;
  status: string;
  saved: boolean;
  breakdown: Record<string, unknown> & { covered?: string[]; missing?: string[] };
  jobs: {
    title: string; location: string | null; is_remote: boolean;
    apply_url: string; posted_at: string | null; closed_at: string | null;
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
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function short(iso: string | null) {
  if (!iso) return '\u2014';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** What a test run found on the form, for applications that are still queued. */
function testNote(a: { status: string; last_error: string | null }): string | null {
  const m = a.status === 'queued' ? /^Dry run: (?:Would stop: )?(.+)$/s.exec(a.last_error ?? '') : null;
  if (!m) return null;
  const note = m[1]!.replace(/^No honest answer on file for /, 'Needs your answer: ');
  return note.length > 110 ? `${note.slice(0, 107)}...` : note;
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'all' } = await searchParams;
  const supabase = await createClient();
  const user = await getUser();

  const [{ data: matches }, { data: prefs }, { data: apps }, { count: resumeCount }] = await Promise.all([
    supabase
      .from('matches')
      .select('id, job_id, score, status, saved, breakdown, jobs(title, location, is_remote, apply_url, posted_at, closed_at, companies(name))')
      .eq('user_id', user!.id)
      // Applied ones live in the tracker below; the feed is for deciding.
      .not('status', 'in', '(dismissed,applied)')
      .order('score', { ascending: false })
      .limit(200)
      .returns<MatchRow[]>(),
    supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle(),
    supabase
      .from('applications')
      .select('id, status, queued_at, submitted_at, last_error, needs_human_reason, jobs(title, companies(name)), resumes(label)')
      .eq('user_id', user!.id)
      .order('queued_at', { ascending: false })
      .limit(100)
      .returns<AppRow[]>(),
    supabase.from('resumes').select('*', { count: 'exact', head: true }).eq('user_id', user!.id),
  ]);

  // Matches scored before a country change (or by the older, looser location
  // rule) are filtered here too, so the feed always follows current choices.
  const wanted: string[] = prefs?.regions ?? [];
  const rows = (matches ?? [])
    .filter((m) => m.jobs && jobFitsCountries(m.jobs.location, m.jobs.is_remote, wanted))
    .filter((m) => !prefs?.remote_only || m.jobs!.is_remote)
    .filter((m) => !m.jobs!.closed_at)
    // Freshers see roles that fit their experience, not 5+ year roles at 45%.
    .filter((m) => fitsExperience(m.breakdown, prefs?.levels))
    .slice(0, 9);
  const threshold = prefs?.min_match_score ?? 80;
  const allApps = apps ?? [];
  const active = FILTERS.find((f) => f.id === status) ?? FILTERS[0]!;
  const shown = allApps.filter((a) => active.match(a.status));

  const cards: MatchCardData[] = rows.map((m) => ({
    id: m.id,
    jobId: m.job_id,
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
      <div className="page-head">
        <div>
          <h1>Your matches</h1>
          <p>Roles scored against your resume, best first.</p>
        </div>
        <div className="filters">
          {regions.length > 0 && <span className="fpill"><MapPin /><b>{regions.join(', ')}</b> + remote</span>}
          {levels.length > 0 && <span className="fpill">Level <b>{levels.join(', ')}</b></span>}
          {titles.slice(0, 3).map((t: string) => <span className="fpill" key={t}>{t}</span>)}
          {prefs?.remote_only && <span className="fpill">Remote only</span>}
          <span className="fpill">Match <b>&ge; {threshold}</b></span>
          <Link className="fpill link" href="/dashboard/jobs#preferences"><SlidersHorizontal /> Change preferences</Link>
        </div>
      </div>

      {(resumeCount ?? 0) === 0 && (
        <FadeIn className="notice">
          <div>
            <b>No resume on file</b>
            <span>Nothing can be scored until there is one. It takes about a minute.</span>
          </div>
          <Link className="btn btn-accent" href="/dashboard/settings">Add your resume</Link>
        </FadeIn>
      )}

      <div className="sec-head">
        <h2>Top job matches</h2>
        <Link href="/dashboard/jobs">Browse all jobs <ArrowRight size={14} /></Link>
      </div>

      {cards.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><Sparkles /></div>
          <b>Nothing scored yet</b>
          <span>
            Scoring runs once a day after new jobs come in. Once your resume is saved and the next run
            finishes, your matches appear here, best first.
          </span>
        </div>
      ) : (
        <div className="jgrid">
          {cards.map((c, i) => <MatchCard key={c.id} m={c} index={i} threshold={threshold} />)}
        </div>
      )}

      <div className="sec-head">
        <h2>Applications</h2>
        <Link href="/dashboard/applications">Open tracker <ArrowRight size={14} /></Link>
      </div>

      <FadeIn className="card">
        <div className="tabrow">
          {FILTERS.map((f) => {
            const n = allApps.filter((a) => f.match(a.status)).length;
            return (
              <Link
                key={f.id}
                href={f.id === 'all' ? '/dashboard' : `/dashboard?status=${f.id}`}
                className={`tabchip${f.id === active.id ? ' on' : ''}`}
                scroll={false}
              >
                {f.label} <em>{n}</em>
              </Link>
            );
          })}
        </div>

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Company</th><th>Role</th><th>Resume</th><th>Status</th><th>Date</th></tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr><td colSpan={5} className="empty-row">No applications match this filter.</td></tr>
              )}
              {shown.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.jobs?.companies?.name ?? '\u2014'}</b></td>
                  <td className="dim">{a.jobs?.title ?? '\u2014'}</td>
                  <td className="dim">{a.resumes?.label ?? 'Default'}</td>
                  <td><span className={`badge b-${a.status}`}>{a.status.replace('_', ' ')}</span>
                    {testNote(a) && <span className="why">{testNote(a)}</span>}
                  </td>
                  <td className="dim">{short(a.submitted_at ?? a.queued_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FadeIn>

      <p className="page-note">
        {allApps.some((a) => testNote(a))
          ? <>Auto apply is in test mode: forms are filled in and checked, but nothing has been sent to these employers yet. </>
          : <>With Auto apply on, matching roles are sent every two hours and show up here. </>}
        Every Apply button opens the employer&apos;s own posting if you would rather send one yourself.
      </p>
    </>
  );
}
