import { isWorking } from '@/lib/flow';
import { DashboardView } from '@/components/DashboardView';
import { describeCountries, jobFitsCountries } from '@/lib/geo';
import { fitsExperience } from '@/lib/match/fit';
import { createClient, getUser } from '@/lib/supabase/server';
import type { MatchRowData } from '@/components/MatchRow';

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
  submit_attempted_at: string | null;
  jobs: { title: string; companies: { name: string } | null } | null;
  resumes: { label: string } | null;
}

const FILTERS = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'submitted', label: 'Applied', match: (s: string) => s === 'submitted' },
  { id: 'inflight', label: 'In progress', match: (s: string) => s === 'queued' || s === 'running' },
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

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ status?: string; skills?: string }> }) {
  const { status = 'all', skills } = await searchParams;
  const supabase = await createClient();
  const user = await getUser();

  const [{ data: matches }, { data: prefs }, { data: apps }, { data: resume }, { count: asked }] = await Promise.all([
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
      .select('id, status, queued_at, submitted_at, last_error, needs_human_reason, submit_attempted_at, jobs(title, companies(name)), resumes(label)')
      .eq('user_id', user!.id)
      .order('queued_at', { ascending: false })
      .limit(100)
      .returns<AppRow[]>(),
    supabase.from('resumes').select('storage_path').eq('user_id', user!.id).eq('is_default', true).maybeSingle(),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user!.id).eq('kind', 'skills').is('read_at', null),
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

  const cards: MatchRowData[] = rows.map((m) => ({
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

  const regions: string[] = prefs?.regions ?? [];
  const levels: string[] = prefs?.levels ?? [];
  const LEVEL: Record<string, string> = { internship: 'Internship', entry: 'Entry level', mid: 'Mid level', experienced: 'Experienced' };

  return (
    <DashboardView
      d={{
        matches: cards,
        threshold,
        filters: [
          prefs?.remote_only ? 'Remote only' : regions.length ? `${describeCountries(regions)} and remote` : 'All countries',
          ...(levels.length ? [levels.map((l) => LEVEL[l] ?? l).join(', ')] : []),
        ],
        hasResume: !!resume,
        askSkills: !!resume && (!!skills || (asked ?? 0) > 0),
        ownPdf: !!resume?.storage_path?.endsWith('.pdf'),
        apps: shown.slice(0, 8).map((a) => ({
          id: a.id, status: a.status, company: a.jobs?.companies?.name ?? 'Unknown', title: a.jobs?.title ?? 'Untitled role',
          date: short(a.submitted_at ?? a.queued_at), reason: a.needs_human_reason, flow: a,
        })),
        counts: FILTERS.map((f) => ({ id: f.id, label: f.label, n: allApps.filter((a) => f.match(a.status)).length })),
        active: active.id,
        needsYou: allApps.filter((a) => a.status === 'needs_human').length,
        working: allApps.some(isWorking),
        waiting: allApps.some((a) => a.status === 'queued'),
      }}
    />
  );
}
