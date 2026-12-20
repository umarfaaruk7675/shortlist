import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, Building2, Clock, MapPin, Wallet } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface JobRow {
  id: string;
  title: string;
  description_text: string | null;
  location: string | null;
  is_remote: boolean;
  department: string | null;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  apply_url: string;
  posted_at: string | null;
  closed_at: string | null;
  companies: { name: string } | null;
}

function ago(iso: string | null) {
  if (!iso) return 'Date not listed';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (d < 1) return 'Posted today';
  return d === 1 ? 'Posted yesterday' : `Posted ${d} days ago`;
}

function money(min: number | null, max: number | null, cur: string | null) {
  if (!min && !max) return null;
  const f = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  const c = cur ? `${cur} ` : '';
  return min && max ? `${c}${f(min)} to ${f(max)}` : `${c}${f((min ?? max)!)}`;
}

/**
 * Split the employer's plain-text description into readable blocks. Lines
 * that look like headings ("Requirements", "What you'll do:") get their own
 * heading; bullet-ish lines become a list. Plain text only: the employer's
 * HTML is never rendered, so nothing from it can run on our page.
 */
function blocks(text: string) {
  const out: Array<{ kind: 'h' | 'p' | 'ul'; items: string[] }> = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^([•▪◦\-*–]|\d+[.)])\s+/.test(line);
    const heading = !bullet && line.length <= 60 && (/:$/.test(line) || /^[A-Z][A-Za-z'’ &/]+$/.test(line)) && line.split(' ').length <= 7;
    const body = line.replace(/^([•▪◦\-*–]|\d+[.)])\s+/, '');
    if (heading) out.push({ kind: 'h', items: [line.replace(/:$/, '')] });
    else if (bullet) {
      const last = out[out.length - 1];
      if (last?.kind === 'ul') last.items.push(body);
      else out.push({ kind: 'ul', items: [body] });
    } else out.push({ kind: 'p', items: [line] });
  }
  return out;
}

export default async function JobDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: job }, { data: match }] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, title, description_text, location, is_remote, department, employment_type, salary_min, salary_max, salary_currency, apply_url, posted_at, closed_at, companies(name)')
      .eq('id', id)
      .maybeSingle<JobRow>(),
    user
      ? supabase.from('matches').select('score, breakdown').eq('user_id', user.id).eq('job_id', id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!job) notFound();

  const company = job.companies?.name ?? 'Company';
  const pay = money(job.salary_min, job.salary_max, job.salary_currency);
  const breakdown = (match?.breakdown ?? {}) as {
    covered?: unknown; missing?: unknown;
    yearsRequired?: number | null; candidateYears?: number | null; caps?: unknown;
  };
  const caps = Array.isArray(breakdown.caps) ? (breakdown.caps as string[]) : [];
  const covered = Array.isArray(breakdown.covered) ? (breakdown.covered as string[]) : [];
  const missing = Array.isArray(breakdown.missing) ? (breakdown.missing as string[]) : [];
  const text = job.description_text?.trim() ?? '';

  return (
    <div className="job-detail">
      <Link href="/dashboard/jobs" className="link back"><ArrowLeft /> Back to jobs</Link>

      <header className="card job-head">
        <div className="card-body">
          <p className="job-co"><Building2 /> {company}</p>
          <h1>{job.title}</h1>
          <div className="jcard-meta">
            <span><MapPin />{job.is_remote ? `Remote${job.location ? ` · ${job.location}` : ''}` : job.location || 'Location not listed'}</span>
            <span><Clock />{ago(job.posted_at)}</span>
            {pay && <span><Wallet />{pay}</span>}
            {job.department && <span>{job.department}</span>}
            {job.employment_type && <span>{job.employment_type}</span>}
          </div>

          {match && (
            <div className="job-match">
              <b>{match.score}% match</b>
              {breakdown.yearsRequired != null && (
                <span className="dim">
                  Experience: asks for {breakdown.yearsRequired}+ years
                  {breakdown.candidateYears != null && `, your resume shows about ${breakdown.candidateYears}`}
                </span>
              )}
              {caps.length > 0 && <span className="job-cap">Score held down: {caps.join('; ')}</span>}
              {covered.length > 0 && (
                <div className="chips">{covered.slice(0, 10).map((k) => <span className="kw kw-y" key={`y${k}`}>{k}</span>)}</div>
              )}
              {missing.length > 0 && (
                <>
                  <span className="dim">Not found in your resume:</span>
                  <div className="chips">{missing.slice(0, 8).map((k) => <span className="kw kw-n" key={`n${k}`}>{k}</span>)}</div>
                </>
              )}
            </div>
          )}

          {job.closed_at ? (
            <p className="msg-err">This posting has closed.</p>
          ) : (
            <a className="btn btn-primary" href={job.apply_url} target="_blank" rel="noopener noreferrer nofollow">
              Apply on {company}&rsquo;s site <ArrowUpRight />
            </a>
          )}
        </div>
      </header>

      <section className="card">
        <div className="card-head"><h2>About the role</h2></div>
        <div className="card-body job-desc">
          {text ? (
            blocks(text).map((b, i) =>
              b.kind === 'h' ? <h3 key={i}>{b.items[0]}</h3>
              : b.kind === 'ul' ? <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
              : <p key={i}>{b.items[0]}</p>
            )
          ) : (
            <p className="dim">The employer did not include a description. Open the posting for details.</p>
          )}
        </div>
      </section>
    </div>
  );
}
