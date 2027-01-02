import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { analyzeJd, bandLines, isHeading } from '@/lib/match/keywords';
import { candidateTitle, coverageFor, readCandidate } from '@/lib/match/pipeline';
import { createAdminClient } from '@/lib/supabase/admin';
import { AUTO_APPLY_PROVIDERS } from '@/lib/match/run';
import { describeGaps } from '@/lib/tailor';

export const runtime = 'nodejs';

/**
 * How well one job fits the signed-in user, checked on demand when they press
 * Apply. Same deterministic scoring as the feed, so the answer matches the
 * score on the card, plus the detail needed to explain it.
 */
export async function GET(request: NextRequest) {
  const jobId = request.nextUrl.searchParams.get('job') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return NextResponse.json({ error: 'Unknown job' }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const [{ data: job }, { data: resume }, { data: prefs }] = await Promise.all([
    supabase.from('jobs').select('id, title, description_text, apply_url, closed_at, provider, companies(name)').eq('id', jobId).maybeSingle(),
    supabase.from('resumes').select('parsed_text, parsed').eq('user_id', user.id).eq('is_default', true).maybeSingle(),
    supabase.from('user_preferences').select('min_match_score, titles').eq('user_id', user.id).maybeSingle(),
  ]);
  if (!job) return NextResponse.json({ error: 'This job is no longer listed' }, { status: 404 });

  const company = (job.companies as unknown as { name?: string } | null)?.name ?? 'the company';
  const threshold = prefs?.min_match_score ?? 80;
  const base = { title: job.title as string, company, applyUrl: job.apply_url as string, closed: !!job.closed_at, threshold, canFill: AUTO_APPLY_PROVIDERS.has(String(job.provider)) && !job.closed_at };

  if (!resume?.parsed_text) return NextResponse.json({ ...base, verdict: 'no_resume' });
  const text = (job.description_text as string | null) ?? '';
  if (text.length < 80) return NextResponse.json({ ...base, verdict: 'unknown' });

  const jd = analyzeJd(text, job.title as string);
  const title = candidateTitle(resume.parsed, prefs?.titles);
  const who = readCandidate(resume.parsed_text, title, { titles: prefs?.titles ?? [] });
  const coverage = coverageFor(jd, who, job.title as string, title);
  const gaps = describeGaps(coverage, jd);
  const caps = coverage.breakdown.caps ?? [];
  // Ticked exactly when the score counted it, including alternatives the posting allows.
  const met = new Set(coverage.covered.map((k) => k.canonical));

  // A score saved before the resume or the scoring changed is brought up to
  // date, so the list shows the number given here.
  const { data: match } = await supabase.from('matches').select('id, score, status, breakdown').eq('user_id', user.id).eq('job_id', jobId).maybeSingle();
  const stale = !!match && match.score !== coverage.score;
  if (stale) {
    const { error } = await createAdminClient().from('matches').update({
      score: coverage.score, gaps,
      breakdown: {
        ...(match.breakdown as Record<string, unknown> | null), ...coverage.breakdown,
        covered: coverage.covered.map((k) => k.surface), missing: [...coverage.missingMust, ...coverage.missingNice].map((k) => k.surface),
      },
      // A newly found gap keeps it from being applied to unseen.
      ...(gaps.length && ['new', 'skipped'].includes(match.status as string) ? { status: 'held' } : {}),
    }).eq('id', match.id).eq('user_id', user.id);
    if (error) console.error('score refresh failed', error.message);
  }

  // The posting's own requirement lines, so the popup can show what is asked
  // even when none of it maps to a skill we recognise.
  const banded = bandLines(text);
  const pickLines = (band: string) => banded
    .filter((b) => b.band === band && b.line.length >= 12 && b.line.length <= 400 && !/:$/.test(b.line) && !isHeading(b.line))
    .map((b) => b.line.replace(/^([•▪◦\-*–]|\d+[.)])\s*/, '').slice(0, 180));
  const asks = [...pickLines('required'), ...pickLines('preferred')].slice(0, 8);
  const recognised = jd.mustHave.length + jd.niceToHave.length;

  const verdict = recognised === 0 && coverage.breakdown.yearsRequired == null && caps.length === 0
    ? 'review'
    : coverage.score >= threshold && caps.length === 0 && coverage.missingMust.length === 0 && jd.disqualifiers.length === 0
      ? 'good'
      : caps.length > 0 || coverage.score < threshold - 20
        ? 'poor'
        : 'partial';

  return NextResponse.json({
    ...base,
    verdict,
    score: coverage.score,
    yearsRequired: coverage.breakdown.yearsRequired ?? null,
    candidateYears: who.years,
    caps,
    must: jd.mustHave.map((k) => ({ skill: k.surface, have: met.has(k.canonical) })),
    nice: jd.niceToHave.map((k) => ({ skill: k.surface, have: met.has(k.canonical) })),
    notes: gaps.filter((g) => !/^Requires /.test(g)),
    asks,
    jobId,
    rescored: stale,
  });
}
