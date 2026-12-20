import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { clientIp, rateLimit } from '@/lib/ratelimit';
import { composeDescription, hashCode, hostOf, type PostInput } from '@/lib/direct-post';
import { hashJob, guessCountry } from '@/lib/ats/normalize';

export const runtime = 'nodejs';

/** Step 2: the emailed code proves the work address, so the job goes live. */
export async function POST(request: NextRequest) {
  const limit = await rateLimit(`post-job-verify:${clientIp(request.headers)}`, 20, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });

  const body = await request.json().catch(() => null) as { id?: unknown; code?: unknown } | null;
  const id = typeof body?.id === 'string' ? body.id : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^\d{6}$/.test(code)) return NextResponse.json({ error: 'Enter the 6-digit code from the email.' }, { status: 400 });

  const db = createAdminClient();
  const { data: post } = await db.from('job_posts').select('*').eq('id', id).maybeSingle();
  if (!post) return NextResponse.json({ error: 'That post was not found. Start again.' }, { status: 404 });
  if (post.verified_at) return NextResponse.json({ ok: true, jobId: post.job_id });
  if (post.attempts >= 5) return NextResponse.json({ error: 'Too many wrong codes. Post the job again.' }, { status: 429 });
  if (Date.parse(post.code_expires_at) < Date.now()) return NextResponse.json({ error: 'The code expired. Post the job again for a new one.' }, { status: 410 });
  if (hashCode(id, code) !== post.code_hash) {
    await db.from('job_posts').update({ attempts: post.attempts + 1 }).eq('id', id);
    return NextResponse.json({ error: 'That code is not right. Check the email and try again.' }, { status: 400 });
  }

  const input: PostInput = {
    companyName: post.company_name, companyWebsite: post.company_website, title: post.title, location: post.location,
    workMode: post.work_mode, minYears: post.min_years, maxYears: post.max_years, salary: post.salary ?? '',
    employmentType: post.employment_type, description: post.description,
    applyEmail: post.apply_email ?? '', applyUrl: post.apply_url ?? '', hrName: post.hr_name, hrEmail: post.hr_email,
  };
  const domain = hostOf(post.company_website)!;
  // One company row per employer domain. Inactive, so the ingest never polls it.
  const { data: company, error: cErr } = await db.from('companies')
    .upsert({ name: post.company_name, provider: 'direct', board_slug: `direct:${domain}`, active: false }, { onConflict: 'provider,board_slug' })
    .select('id').single();
  if (cErr || !company) {
    console.error('direct company upsert failed', cErr?.message);
    return NextResponse.json({ error: 'Could not publish right now. Try again in a minute.' }, { status: 500 });
  }

  const description = composeDescription(input);
  const applyUrl = post.apply_url || `mailto:${post.apply_email}?subject=${encodeURIComponent(`Application for ${post.title}`)}`;
  const now = new Date().toISOString();
  const { data: job, error: jErr } = await db.from('jobs').insert({
    company_id: company.id,
    provider: 'direct',
    ats_job_id: id,
    title: post.title,
    description_text: description,
    location: post.location,
    country: guessCountry(post.location),
    is_remote: post.work_mode === 'remote',
    employment_type: post.employment_type,
    apply_url: applyUrl,
    posted_at: now,
    last_seen_at: now,
    // The employer stated it; 0 means freshers are welcome.
    years_required: post.min_years,
    content_hash: hashJob({ title: post.title, descriptionText: description, location: post.location, applyUrl }),
  }).select('id').single();
  if (jErr || !job) {
    console.error('direct job insert failed', jErr?.message);
    return NextResponse.json({ error: 'Could not publish right now. Try again in a minute.' }, { status: 500 });
  }
  await db.from('job_posts').update({ verified_at: now, job_id: job.id }).eq('id', id);
  return NextResponse.json({ ok: true, jobId: job.id });
}
