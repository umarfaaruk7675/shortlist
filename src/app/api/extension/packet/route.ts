import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit } from '@/lib/ratelimit';
import { parse } from '@/lib/validation';
import { isFormHost, jobKey, type FormPacket } from '@/lib/extension';
import { renderResumePdf, unsupportedLetters } from '@/lib/resume/pdf';
import { applyAddress, formUrl, providerOf } from '../../../../../worker/form';
import { buildApplicant } from '../../../../../worker/applicant';
import { resumePdf } from '../../../../../worker/resume-pdf';

export const runtime = 'nodejs';

const OPEN = ['queued', 'needs_human', 'failed'];
const IN_BROWSER = 'You are finishing this one in your own browser.';

/**
 * What the browser extension needs to fill one application: the user's own
 * details and resume, and the address of the form. Asked for by the extension
 * from the user's signed-in Shortliz page, so there is no separate key to leak.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const limit = await rateLimit(`ext-packet:${user.id}`, 60, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many forms in the last hour. Try again shortly.' }, { status: 429 });

  const parsed = parse(z.object({ applicationId: z.string().uuid() }), await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: 'Unknown application' }, { status: 400 });

  // Service role, so every read below names the signed-in user.
  const db = createAdminClient();
  const { data: app } = await db.from('applications').select('id, job_id, status, user_answers')
    .eq('id', parsed.data.applicationId).eq('user_id', user.id).maybeSingle();
  if (!app) return NextResponse.json({ error: 'Unknown application' }, { status: 404 });
  if (app.status === 'running') return NextResponse.json({ error: 'This form is being filled right now. Try again in a minute.' }, { status: 409 });
  if (!OPEN.includes(app.status)) return NextResponse.json({ error: 'This application is already finished.' }, { status: 409 });

  const [{ data: job }, { data: profile }, { data: resume }, { data: saved }] = await Promise.all([
    db.from('jobs').select('title, apply_url, location, country, closed_at, provider, ats_job_id, companies(name, board_slug)').eq('id', app.job_id).maybeSingle(),
    db.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    db.from('resumes').select('parsed_text, parsed').eq('user_id', user.id).eq('is_default', true).maybeSingle(),
    db.from('saved_answers').select('question_key, answer').eq('user_id', user.id).limit(1000),
  ]);
  if (!job || job.closed_at) return NextResponse.json({ error: 'This posting has closed.' }, { status: 410 });
  if (!resume?.parsed_text) return NextResponse.json({ error: 'Add your resume first.' }, { status: 400 });
  if (unsupportedLetters(`${resume.parsed_text} ${profile?.full_name ?? ''}`).length) {
    return NextResponse.json({ error: 'Your resume has letters our PDF cannot show. Apply with your own file.' }, { status: 400 });
  }

  const company = job.companies as unknown as { name?: string; board_slug?: string } | null;
  const address = await applyAddress({ ...job, board_slug: company?.board_slug });
  const url = isFormHost(address) ? formUrl(address, providerOf(address)) : '';
  if (!url || !jobKey(url)) return NextResponse.json({ error: 'We cannot fill this form yet. Apply on their site.' }, { status: 400 });

  // Out of the queue before it opens, so the worker cannot send the same one.
  if (app.status === 'queued') {
    const { data: moved, error } = await db.from('applications')
      .update({ status: 'needs_human', needs_human_reason: IN_BROWSER, last_error: null })
      .eq('id', app.id).eq('user_id', user.id).eq('status', 'queued').select('id');
    if (error || !moved?.length) return NextResponse.json({ error: 'This form is being filled right now. Try again in a minute.' }, { status: 409 });
  }

  const { applicant, builtResume, fileName } = buildApplicant({
    profile, resume: { parsed: resume.parsed, parsed_text: resume.parsed_text }, job,
    email: user.email ?? (profile?.email as string | undefined) ?? '',
    given: (app.user_answers ?? {}) as Record<string, string>,
    saved: Object.fromEntries((saved ?? []).map((r) => [r.question_key as string, r.answer as string])),
  });
  const pdf = builtResume ? await renderResumePdf(builtResume) : await resumePdf(resume.parsed_text, applicant.fullName);
  const packet: FormPacket = {
    applicationId: app.id, url, title: job.title, company: company?.name ?? '', applicant,
    resume: { name: fileName, base64: Buffer.from(pdf).toString('base64') },
  };
  return NextResponse.json(packet, { headers: { 'cache-control': 'no-store' } });
}
