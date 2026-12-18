import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizeCron } from '@/lib/cron';
import { listJobsSafe } from '@/lib/ats/connectors';
import { SEED_BOARDS } from '@/lib/boards';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * Pull fresh postings from every known board.
 *
 * Boards are processed in small concurrent groups: sequential would not finish
 * inside the function timeout, and unbounded parallelism would hammer the ATS
 * providers whose free endpoints we depend on.
 */
export async function GET(request: NextRequest) {
  const auth = authorizeCron(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const supabase = createAdminClient();
  const started = Date.now();

  const { data: known } = await supabase.from('companies').select('id, provider, board_slug, name');
  let boards = (known ?? []).map((c) => ({
    id: c.id as string, provider: c.provider as 'greenhouse' | 'lever' | 'ashby',
    slug: c.board_slug as string, name: c.name as string,
  }));

  // First run: seed the catalogue.
  if (boards.length === 0) {
    const { data: inserted, error } = await supabase
      .from('companies')
      .upsert(
        SEED_BOARDS.map((b) => ({ name: b.name, provider: b.provider, board_slug: b.slug })),
        { onConflict: 'provider,board_slug' }
      )
      .select('id, provider, board_slug, name');
    if (error) {
      return NextResponse.json({ error: 'could not seed companies', detail: error.message }, { status: 500 });
    }
    boards = (inserted ?? []).map((c) => ({
      id: c.id as string, provider: c.provider as 'greenhouse' | 'lever' | 'ashby',
      slug: c.board_slug as string, name: c.name as string,
    }));
  }

  let upserted = 0;
  const failures: Array<{ board: string; error: string; retryable: boolean }> = [];
  const CONCURRENCY = 4;

  for (let i = 0; i < boards.length; i += CONCURRENCY) {
    const group = boards.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      group.map(async (b) => ({ board: b, result: await listJobsSafe(b.provider, b.slug) }))
    );

    for (const { board, result } of results) {
      if (result.error) {
        failures.push({ board: `${board.provider}/${board.slug}`, error: result.error, retryable: result.retryable });
        continue;
      }
      if (!result.jobs.length) continue;

      const rows = result.jobs.map((j) => ({
        company_id: board.id,
        provider: j.provider,
        ats_job_id: j.atsJobId,
        title: j.title,
        description: j.descriptionHtml,
        description_text: j.descriptionText,
        location: j.location,
        country: j.country,
        is_remote: j.isRemote,
        department: j.department,
        employment_type: j.employmentType,
        salary_min: j.salaryMin,
        salary_max: j.salaryMax,
        salary_currency: j.salaryCurrency,
        apply_url: j.applyUrl,
        posted_at: j.postedAt,
        content_hash: j.contentHash,
        last_seen_at: new Date().toISOString(),
        closed_at: null,
      }));

      // Chunked: a single statement with thousands of rows risks a timeout,
      // and one bad chunk should not lose the rest of the board.
      //
      // 200, not 500. Job descriptions run to several KB each, so a 500-row
      // upsert of a big board (Anthropic, Airwallex) exceeded Postgres's
      // statement timeout and lost the whole board. Smaller statements cost a
      // few more round trips and finish.
      for (let k = 0; k < rows.length; k += 200) {
        const chunk = rows.slice(k, k + 200);
        const { error } = await supabase.from('jobs').upsert(chunk, { onConflict: 'provider,ats_job_id' });
        if (error) {
          failures.push({ board: `${board.provider}/${board.slug}`, error: error.message, retryable: true });
        } else {
          upserted += chunk.length;
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    boards: boards.length,
    jobsUpserted: upserted,
    failures,
    ms: Date.now() - started,
  });
}
