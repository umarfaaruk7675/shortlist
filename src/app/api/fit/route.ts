import { IMPLIED_BY } from '@/lib/match/taxonomy';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { analyzeJd, bandLines, computeCoverage, estimateYears, inventoryResume, isHeading } from '@/lib/match/keywords';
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
    supabase.from('user_preferences').select('min_match_score').eq('user_id', user.id).maybeSingle(),
  ]);
  if (!job) return NextResponse.json({ error: 'This job is no longer listed' }, { status: 404 });

  const company = (job.companies as unknown as { name?: string } | null)?.name ?? 'the company';
  const threshold = prefs?.min_match_score ?? 80;
  const base = { title: job.title as string, company, applyUrl: job.apply_url as string, closed: !!job.closed_at, threshold, canFill: AUTO_APPLY_PROVIDERS.has(String(job.provider)) && !job.closed_at };

  if (!resume?.parsed_text) return NextResponse.json({ ...base, verdict: 'no_resume' });
  const text = (job.description_text as string | null) ?? '';
  if (text.length < 80) return NextResponse.json({ ...base, verdict: 'unknown' });

  const jd = analyzeJd(text, job.title as string);
  const inventory = inventoryResume(resume.parsed_text);
  const headline = ((resume.parsed as { builder?: { headline?: string } } | null)?.builder?.headline ?? '').trim();
  const years = estimateYears(resume.parsed_text);
  const coverage = computeCoverage(jd, inventory, { resumeTitleText: headline, candidateYears: years, jobTitle: job.title as string });
  const caps = coverage.breakdown.caps ?? [];
  // Read fresh from the resume text, the same way the profile page does, so
  // both always use the current skill list.
  // A requirement also counts as met when the resume names a more specific
  // skill that shows it (OpenCV for computer vision), same as the score.
  const has = (c: string) => inventory.has(c) || (IMPLIED_BY[c] ?? []).some((x) => inventory.has(x));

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
    candidateYears: years,
    caps,
    must: jd.mustHave.map((k) => ({ skill: k.surface, have: has(k.canonical) })),
    nice: jd.niceToHave.map((k) => ({ skill: k.surface, have: has(k.canonical) })),
    notes: describeGaps(coverage, jd).filter((g) => !/^Requires /.test(g)),
    asks,
    jobId,
  });
}
