import { AnswerQuestions } from '@/components/AnswerQuestions';
import type { PendingQuestion } from '@/lib/form-answers';
import { needsYouLines } from '@/lib/needs-you';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { FadeIn, Stagger, StaggerItem } from '@/components/motion';
import { createClient, getUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface AppRow {
  id: string; status: string; queued_at: string; submitted_at: string | null;
  last_error: string | null; needs_human_reason: string | null; confirmation_ref: string | null;
  pending_questions?: PendingQuestion[] | null;
  preview_path?: string | null; preview_url?: string | null;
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
  if (!iso) return '\u2014';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function Tracker({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = 'pipeline' } = await searchParams;
  const supabase = await createClient();
  const user = await getUser();

  const appCols = 'id, status, queued_at, submitted_at, last_error, needs_human_reason, confirmation_ref, jobs(title, apply_url, companies(name)), resumes(label)';
  const readApps = (cols: string) => supabase.from('applications').select(cols)
    .eq('user_id', user!.id).order('queued_at', { ascending: false }).limit(200).returns<AppRow[]>();
  const [appsFirst, { data: saved }] = await Promise.all([
    readApps(`${appCols}, preview_path, pending_questions`),
    supabase
      .from('matches')
      .select('id, score, created_at, jobs(title, location, is_remote, apply_url, companies(name))')
      .eq('user_id', user!.id)
      .eq('saved', true)
      .order('created_at', { ascending: false })
      .limit(100)
      .returns<SavedRow[]>(),
  ]);
  // Before migration 0018 there is no preview_path column.
  let apps = appsFirst.data;
  // Before migration 0020 there are no pending_questions.
  if (appsFirst.error && /pending_questions/.test(appsFirst.error.message)) apps = (await readApps(`${appCols}, preview_path`)).data;
  if (appsFirst.error && /preview_path/.test(appsFirst.error.message)) apps = (await readApps(appCols)).data;
  // Short-lived links to each filled-in form picture.
  const withPreview = (apps ?? []).filter((a) => a.preview_path);
  if (withPreview.length) {
    const { data: signed } = await supabase.storage.from('previews').createSignedUrls(withPreview.map((a) => a.preview_path!), 3600);
    const byPath = new Map((signed ?? []).map((x) => [x.path, x.signedUrl]));
    for (const a of withPreview) a.preview_url = byPath.get(a.preview_path!) ?? null;
  }


  const rows = apps ?? [];
  const savedRows = saved ?? [];
  const onSaved = view === 'saved';

  const dash = '\u2014';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tracker</h1>
          <p>{rows.length} applications · {savedRows.length} saved</p>
        </div>
      </div>

      <div className="tabrow standalone">
        <Link href="/dashboard/applications" scroll={false} className={`tabchip${onSaved ? '' : ' on'}`}>Pipeline <em>{rows.length}</em></Link>
        <Link href="/dashboard/applications?view=saved" scroll={false} className={`tabchip${onSaved ? ' on' : ''}`}>Saved <em>{savedRows.length}</em></Link>
      </div>

      {onSaved ? (
        <FadeIn className="card">
          <div className="card-head"><h2>Saved for later</h2></div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Company</th><th>Role</th><th>Where</th><th>Match</th><th></th></tr></thead>
              <tbody>
                {savedRows.length === 0 && (
                  <tr><td colSpan={5} className="empty-row">Nothing saved. Hit Save on any job card to park it here.</td></tr>
                )}
                {savedRows.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.jobs?.companies?.name ?? dash}</b></td>
                    <td className="dim">{s.jobs?.title ?? dash}</td>
                    <td className="dim">{s.jobs?.is_remote ? 'Remote' : s.jobs?.location ?? dash}</td>
                    <td><span className="badge b-score">{s.score}%</span></td>
                    <td style={{ textAlign: 'right' }}>
                      {s.jobs?.apply_url && (
                        <a className="act go" href={s.jobs.apply_url} target="_blank" rel="noopener noreferrer nofollow">Apply <ArrowUpRight /></a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      ) : (
        <>
          <Stagger className="stages" onMount>
            {STAGES.map((st) => {
              const n = rows.filter((r) => r.status === st.id).length;
              return (
                <StaggerItem className={`stage-box${n > 0 ? ' live' : ''}`} key={st.id}>
                  <b>{n}</b>
                  <span>{st.label}</span>
                  <small>{st.hint}</small>
                </StaggerItem>
              );
            })}
          </Stagger>

          <FadeIn className="card">
            <div className="card-head"><h2>History</h2><span>LAST 200</span></div>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Company</th><th>Role</th><th>Resume</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="empty-row">
                        Nothing here yet. Turn on Auto apply in Profile, or apply from any job card.
                      </td>
                    </tr>
                  )}
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td><b>{r.jobs?.companies?.name ?? dash}</b></td>
                      <td className="dim">{r.jobs?.title ?? dash}</td>
                      <td className="dim">{r.resumes?.label ?? 'Default'}</td>
                      <td>
                        <span className={`badge b-${r.status}`}>{r.status === 'needs_human' ? 'needs you' : r.status}</span>
                        {r.status === 'needs_human' && needsYouLines(r.needs_human_reason).map((l) => <span className="why" key={l}>{l}</span>)}
                        {r.status === 'needs_human' && !!r.pending_questions?.length && (
                          <div><AnswerQuestions applicationId={r.id} questions={r.pending_questions} /></div>
                        )}
                        {(r.status === 'needs_human' || r.status === 'failed' || (r.status === 'queued' && /^Dry run: (?!Ready)/.test(r.last_error ?? ''))) && r.jobs?.apply_url && (
                          <a className="link" style={{ display: 'inline-block', marginTop: 6, fontSize: 12.5 }} href={r.jobs.apply_url} target="_blank" rel="noopener noreferrer nofollow">
                            Apply yourself &rarr;
                          </a>
                        )}
                        {r.last_error && <span className="why">{r.last_error.slice(0, 120)}</span>}
                        {r.preview_url && (
                          <a className="link" style={{ display: 'inline-block', marginTop: 6, fontSize: 12.5 }} href={r.preview_url} target="_blank" rel="noopener noreferrer">
                            View filled form &rarr;
                          </a>
                        )}
                      </td>
                      <td className="dim">{short(r.submitted_at ?? r.queued_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </FadeIn>
        </>
      )}
    </>
  );
}
