import { flowNote, isWorking } from '@/lib/flow';
import { FlowSteps } from '@/components/FlowSteps';
import { KeepFresh } from '@/components/KeepFresh';
import { ApplyAll } from '@/components/ApplyAll';
import { readyToSend } from '@/lib/ready';
import { BrowserFinish } from '@/components/BrowserFinish';
import { AUTO_APPLY_PROVIDERS } from '@/lib/match/run';
import { AnswerQuestions } from '@/components/AnswerQuestions';
import type { PendingQuestion } from '@/lib/form-answers';
import { needsYouLines } from '@/lib/needs-you';
import Link from 'next/link';
import { createClient, getUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface AppRow {
  id: string; status: string; queued_at: string; submitted_at: string | null;
  last_error: string | null; needs_human_reason: string | null; confirmation_ref: string | null; submit_attempted_at: string | null;
  pending_questions?: PendingQuestion[] | null;
  preview_path?: string | null; preview_url?: string | null;
  jobs: { title: string; apply_url: string; provider: string; closed_at: string | null; companies: { name: string } | null } | null;
  resumes: { label: string } | null;
}

interface SavedRow {
  id: string; score: number; created_at: string;
  jobs: { title: string; location: string | null; is_remote: boolean; apply_url: string; companies: { name: string } | null } | null;
}

const VIEWS: { id: string; label: string; has: string[] | null }[] = [
  { id: 'all', label: 'All', has: null },
  { id: 'needs', label: 'Needs you', has: ['needs_human'] },
  { id: 'progress', label: 'In progress', has: ['queued', 'running'] },
  { id: 'submitted', label: 'Applied', has: ['submitted'] },
  { id: 'failed', label: 'Failed', has: ['failed'] },
  { id: 'skipped', label: 'Skipped', has: ['abandoned'] },
];

/** Only what the steps do not say. */
const STATUS: Record<string, string> = { needs_human: 'Needs you', failed: 'Failed', abandoned: 'Skipped' };

function short(iso: string | null) {
  if (!iso) return '\u2014';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function Tracker({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = 'all' } = await searchParams;
  const supabase = await createClient();
  const user = await getUser();

  const appCols = 'id, status, queued_at, submitted_at, last_error, needs_human_reason, confirmation_ref, submit_attempted_at, jobs(title, apply_url, provider, closed_at, companies(name)), resumes(label)';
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
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0];
  const inView = (has: string[] | null) => (has ? rows.filter((r) => has.includes(r.status)) : rows);
  const shown = inView(current.has);

  return (
    <>
      <header className="v2-head"><h1>Tracker</h1></header>
      <KeepFresh working={rows.some(isWorking)} waiting={rows.some((r) => r.status === 'queued')} />

      <ApplyAll ids={rows.filter(readyToSend).map((r) => r.id)} />

      <nav className="v2-filter" aria-label="Filter applications">
        {VIEWS.map((v) => (
          <Link key={v.id} scroll={false} href={v.id === 'all' ? '/dashboard/applications' : `/dashboard/applications?view=${v.id}`} aria-current={!onSaved && v.id === current.id ? 'true' : undefined}>
            {v.label} <span>{inView(v.has).length}</span>
          </Link>
        ))}
        <Link scroll={false} href="/dashboard/applications?view=saved" aria-current={onSaved ? 'true' : undefined}>Saved <span>{savedRows.length}</span></Link>
      </nav>

      {onSaved ? (
        savedRows.length === 0 ? <p className="v2-empty">Nothing saved. Tap the bookmark on any job to keep it here.</p> : (
          <ul className="v2-list">
            {savedRows.map((r) => (
              <li className="mrow" key={r.id}>
                <span className="mrow-score">{r.score}<i>%</i></span>
                <div className="mrow-main">
                  <h3>{r.jobs?.title ?? 'Job removed'}</h3>
                  <p>{[r.jobs?.companies?.name, r.jobs?.is_remote ? 'Remote' : r.jobs?.location].filter(Boolean).join(' \u00b7 ')}</p>
                </div>
                {r.jobs?.apply_url && <div className="mrow-act"><a className="btn2" href={r.jobs.apply_url} target="_blank" rel="noopener noreferrer nofollow">Apply</a></div>}
              </li>
            ))}
          </ul>
        )
      ) : shown.length === 0 ? (
        <p className="v2-empty">{rows.length === 0 ? <>Nothing here yet. Apply to a job, or switch on Auto apply in <Link href="/dashboard/settings#auto-apply">Profile</Link>.</> : 'Nothing here.'}</p>
      ) : (
        <ul className="v2-list">
          {shown.map((r) => {
            const waiting = r.status === 'needs_human';
            const stuck = waiting || r.status === 'failed' || (r.status === 'queued' && /^Dry run: (?!Ready|Filling)/.test(r.last_error ?? ''));
            const note = flowNote(r);
            return (
              <li className="arow" key={r.id}>
                <div className="mrow-main">
                  <h3>{r.jobs?.title ?? 'Job removed'}</h3>
                  <p>{[r.jobs?.companies?.name, short(r.submitted_at ?? r.queued_at)].filter(Boolean).join(' \u00b7 ')}</p>
                  <FlowSteps app={r} />
                  {waiting && needsYouLines(r.needs_human_reason).map((l) => <p className="mrow-why" key={l}>{l}</p>)}
                  {waiting && !!r.pending_questions?.length && <AnswerQuestions applicationId={r.id} questions={r.pending_questions} />}
                  {note && <p className="mrow-why">{note}</p>}
                  {r.jobs && ['needs_human', 'failed', 'queued'].includes(r.status) && !isWorking(r) && (
                    <BrowserFinish applicationId={r.id} canFill={AUTO_APPLY_PROVIDERS.has(r.jobs.provider)} maybeSent={!!r.submit_attempted_at} quiet={!!r.pending_questions?.length} />
                  )}
                  {((stuck && r.jobs?.apply_url) || r.preview_url) && (
                    <p className="mrow-links">
                      {stuck && r.jobs?.apply_url && <a href={r.jobs.apply_url} target="_blank" rel="noopener noreferrer nofollow">Apply yourself</a>}
                      {r.preview_url && <a href={r.preview_url} target="_blank" rel="noopener noreferrer">View filled form</a>}
                    </p>
                  )}
                </div>
                {STATUS[r.status] && <span className={`st st-${r.status}`}>{STATUS[r.status]}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
