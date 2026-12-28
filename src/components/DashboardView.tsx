import Link from 'next/link';
import { needsYouSummary } from '@/lib/needs-you';
import { MatchRow, type MatchRowData } from '@/components/MatchRow';

export interface DashApp { id: string; status: string; company: string; title: string; date: string; reason: string | null; error: string | null }

export interface DashboardData {
  matches: MatchRowData[];
  threshold: number;
  /** "India and remote", "Entry level": what the list is filtered to. */
  filters: string[];
  hasResume: boolean;
  apps: DashApp[];
  counts: { id: string; label: string; n: number }[];
  active: string;
  needsYou: number;
}

const STATUS: Record<string, string> = { queued: 'Queued', running: 'Applying', submitted: 'Submitted', needs_human: 'Needs you', failed: 'Failed', abandoned: 'Skipped' };

export function DashboardView({ d }: { d: DashboardData }) {
  return (
    <>
      <header className="v2-head">
        <h1>{d.matches.length ? 'Jobs that fit you' : 'Your matches'}</h1>
        <p>{d.filters.join(' · ')} <Link href="/dashboard/jobs?prefs=1#preferences">Change</Link></p>
      </header>

      {!d.hasResume ? (
        <div className="v2-note"><span>Add your resume to see jobs scored for you.</span><Link className="btn2 solid" href="/dashboard/settings">Add resume</Link></div>
      ) : d.needsYou > 0 && (
        <div className="v2-note"><span>{d.needsYou === 1 ? '1 application needs' : `${d.needsYou} applications need`} an answer from you.</span><Link className="btn2 solid" href="/dashboard/applications?view=needs">Answer now</Link></div>
      )}

      {d.matches.length === 0 ? (
        <p className="v2-empty">No matches yet. New jobs are scored every 4 hours. <Link href="/dashboard/jobs">Browse all jobs</Link></p>
      ) : (
        <ul className="v2-list">{d.matches.map((m) => <MatchRow key={m.id} m={m} threshold={d.threshold} />)}</ul>
      )}
      <Link className="v2-more" href="/dashboard/jobs">Browse all jobs</Link>

      <section className="v2-block" aria-labelledby="apps-h">
        <div className="v2-sec"><h2 id="apps-h">Applications</h2><Link href="/dashboard/applications">Open tracker</Link></div>
        <nav className="v2-filter" aria-label="Filter applications">
          {d.counts.map((c) => (
            <Link key={c.id} scroll={false} href={c.id === 'all' ? '/dashboard' : `/dashboard?status=${c.id}`} aria-current={c.id === d.active ? 'true' : undefined}>
              {c.label} <span>{c.n}</span>
            </Link>
          ))}
        </nav>
        {d.apps.length === 0 ? <p className="v2-empty">Nothing here yet.</p> : (
          <ul className="v2-list">
            {d.apps.map((a) => {
              const why = a.status === 'needs_human' ? needsYouSummary(a.reason) : a.status === 'failed' ? a.error?.slice(0, 110) : null;
              return (
                <li className="arow" key={a.id}>
                  <div className="mrow-main"><h3>{a.title}</h3><p>{a.company} · {a.date}</p>{why && <p className="mrow-why">{why}</p>}</div>
                  <span className={`st st-${a.status}`}>{STATUS[a.status] ?? a.status}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
