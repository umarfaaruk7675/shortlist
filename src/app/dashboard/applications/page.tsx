import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface AppRow {
  id: string; status: string; queued_at: string; submitted_at: string | null;
  last_error: string | null; needs_human_reason: string | null; confirmation_ref: string | null;
  jobs: { title: string; apply_url: string; companies: { name: string } | null } | null;
  resumes: { label: string } | null;
}

interface SavedRow {
  id: string; score: number; created_at: string;
  jobs: { title: string; location: string | null; is_remote: boolean; apply_url: string; companies: { name: string } | null } | null;
}

const STAGES = [
  { id: 'queued', label: 'Queued', hint: 'Waiting for a worker' },
  { id: 'running', label: 'In flight', hint: 'Being filled in' },
  { id: 'submitted', label: 'Submitted', hint: 'Sent to the employer' },
  { id: 'needs_human', label: 'Needs you', hint: 'Blocked on a question' },
  { id: 'failed', label: 'Failed', hint: 'Something went wrong' },
];

function short(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function Tracker({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = 'pipeline' } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: apps }, { data: saved }] = await Promise.all([
    supabase
      .from('applications')
      .select('id, status, queued_at, submitted_at, last_error, needs_human_reason, confirmation_ref, jobs(title, apply_url, companies(name)), resumes(label)')
      .order('queued_at', { ascending: false })
      .limit(200)
      .returns<AppRow[]>(),
    supabase
      .from('matches')
      .select('id, score, created_at, jobs(title, location, is_remote, apply_url, companies(name))')
      .eq('user_id', user!.id)
      .eq('saved', true)
      .order('created_at', { ascending: false })
      .limit(100)
      .returns<SavedRow[]>(),
  ]);

  const rows = apps ?? [];
  const savedRows = saved ?? [];
  const onSaved = view === 'saved';

  return (
    <>
      <div className="sechead">
        <h2>Tracker</h2>
        <span className="sechead-n">{rows.length} applications · {savedRows.length} saved</span>
      </div>

      <div className="tabrow standalone">
        <Link href="/dashboard/applications" className={`tabchip${onSaved ? '' : ' on'}`}>Pipeline <em>{rows.length}</em></Link>
        <Link href="/dashboard/applications?view=saved" className={`tabchip${onSaved ? ' on' : ''}`}>Saved <em>{savedRows.length}</em></Link>
      </div>

      {onSaved ? (
        <div className="card">
          <div className="ch"><h2>Saved for later</h2></div>
          <table className="tbl">
            <thead><tr><th>Company</th><th>Role</th><th>Where</th><th>Match</th><th></th></tr></thead>
            <tbody>
              {savedRows.length === 0 && (
                <tr><td colSpan={5} className="tbl-empty">Nothing saved. Hit Save on any job card to park it here.</td></tr>
              )}
              {savedRows.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.jobs?.companies?.name ?? '—'}</b></td>
                  <td className="tbl-dim">{s.jobs?.title ?? '—'}</td>
                  <td className="tbl-dim">{s.jobs?.is_remote ? 'Remote' : s.jobs?.location ?? '—'}</td>
                  <td><span className="badge b-submitted">{s.score}%</span></td>
                  <td>
                    <a className="mini go" href={s.jobs?.apply_url ?? '#'} target="_blank" rel="noopener noreferrer nofollow">Apply ↗</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="pipeline">
            {STAGES.map((st) => {
              const n = rows.filter((r) => r.status === st.id).length;
              return (
                <div className={`pipe${n > 0 ? ' live' : ''}`} key={st.id}>
                  <b>{n}</b>
                  <span>{st.label}</span>
                  <small>{st.hint}</small>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="ch"><h2>History</h2><span>LAST 200</span></div>
            <table className="tbl">
              <thead><tr><th>Company</th><th>Role</th><th>Resume</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="tbl-empty">
                      Nothing applied for yet. Submitting is not built — matches are found and
                      scored, but the last step is still yours.
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.jobs?.companies?.name ?? '—'}</b></td>
                    <td className="tbl-dim">{r.jobs?.title ?? '—'}</td>
                    <td className="tbl-dim">{r.resumes?.label ?? 'Default'}</td>
                    <td>
                      <span className={`badge b-${r.status}`}>{r.status.replace('_', ' ')}</span>
                      {r.needs_human_reason && <span className="tbl-why">{r.needs_human_reason}</span>}
                      {r.last_error && <span className="tbl-why">{r.last_error.slice(0, 70)}</span>}
                    </td>
                    <td className="tbl-dim">{short(r.submitted_at ?? r.queued_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
