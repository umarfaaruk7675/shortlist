import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface AppRow {
  id: string; status: string; queued_at: string; submitted_at: string | null;
  last_error: string | null; needs_human_reason: string | null; confirmation_ref: string | null;
  jobs: { title: string; apply_url: string; companies: { name: string } | null } | null;
}

const LABEL: Record<string, { text: string; cls: string }> = {
  queued:      { text: 'Queued',     cls: 'n' },
  running:     { text: 'Applying',   cls: 'g' },
  submitted:   { text: 'Submitted',  cls: 'g' },
  failed:      { text: 'Failed',     cls: 'r' },
  needs_human: { text: 'Needs you',  cls: 'a' },
  abandoned:   { text: 'Abandoned',  cls: 'n' },
};

export default async function Applications() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('applications')
    .select('id, status, queued_at, submitted_at, last_error, needs_human_reason, confirmation_ref, jobs(title, apply_url, companies(name))')
    .order('queued_at', { ascending: false })
    .limit(100)
    .returns<AppRow[]>();

  const rows = data ?? [];
  const needsYou = rows.filter((r) => r.status === 'needs_human');

  return (
    <>
      <div className="mh">
        <div><h1>Applications</h1><p>{rows.length} total · newest first</p></div>
      </div>

      {needsYou.length > 0 && (
        <div className="note" style={{ marginTop: 0, marginBottom: 16 }}>
          <b>{needsYou.length} {needsYou.length === 1 ? 'application needs' : 'applications need'} you</b>
          These forms asked for something Shortlist won&apos;t do on its own — usually a human
          verification step, or a question it had no honest answer for. Open each posting and finish it.
        </div>
      )}

      <div className="card">
        <div className="ch"><h2>History</h2><span>LAST 100</span></div>
        {rows.length === 0 && <div className="empty">Nothing applied for yet.</div>}
        {rows.map((r) => {
          const l = LABEL[r.status] ?? { text: r.status, cls: 'n' };
          return (
            <div className="q" key={r.id}>
              <span className={`sd ${l.cls}`} style={{ width: 7, height: 7, borderRadius: '50%' }} />
              <span className="qt">
                <b>{r.jobs?.companies?.name ?? 'Unknown'} · {r.jobs?.title ?? 'Role'}</b>
                <span>
                  {l.text.toUpperCase()}
                  {r.confirmation_ref ? ` · REF ${r.confirmation_ref}` : ''}
                  {r.needs_human_reason ? ` · ${r.needs_human_reason.toUpperCase()}` : ''}
                  {r.last_error ? ` · ${r.last_error.slice(0, 60).toUpperCase()}` : ''}
                </span>
              </span>
              <span className="qs">
                {r.submitted_at
                  ? new Date(r.submitted_at).toLocaleDateString()
                  : new Date(r.queued_at).toLocaleDateString()}
              </span>
            </div>
          );
        })}
        {rows.length > 0 && <div className="cap">One application per job, enforced in the database.</div>}
      </div>
    </>
  );
}
