import { createHash } from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { clientIp, rateLimit } from '@/lib/ratelimit';
import { mailer, sender } from '@/lib/mail';
import { hashCode, newCode, postProblem, postSchema } from '@/lib/direct-post';

export const runtime = 'nodejs';

/**
 * Step 1 of posting a job: check the form, save it unpublished, and email a
 * six-digit code to the poster's work address. Nothing is visible until that
 * code comes back (see ./verify).
 */
export async function POST(request: NextRequest) {
  const ip = clientIp(request.headers);
  const byIp = await rateLimit(`post-job:${ip}`, 6, 3600);
  if (!byIp.allowed) return NextResponse.json({ error: 'Too many posts from here. Try again in an hour.' }, { status: 429 });

  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the form.' }, { status: 400 });
  const p = parsed.data;
  const problem = postProblem(p);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const byEmail = await rateLimit(`post-job-email:${p.hrEmail.toLowerCase()}`, 10, 86_400);
  if (!byEmail.allowed) return NextResponse.json({ error: 'This email has posted many jobs today. Try again tomorrow.' }, { status: 429 });

  const t = mailer();
  if (!t) return NextResponse.json({ error: 'Posting is not open yet: email is not set up on the server.' }, { status: 503 });

  const db = createAdminClient();
  const id = crypto.randomUUID();
  const code = newCode();
  const { error } = await db.from('job_posts').insert({
    id,
    company_name: p.companyName, company_website: p.companyWebsite, title: p.title, location: p.location,
    work_mode: p.workMode, min_years: p.minYears, max_years: p.maxYears ?? null, salary: p.salary || null,
    employment_type: p.employmentType, description: p.description,
    apply_email: p.applyEmail || null, apply_url: p.applyUrl || null,
    hr_name: p.hrName, hr_email: p.hrEmail.toLowerCase(),
    code_hash: hashCode(id, code), code_expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    ip_hash: createHash('sha256').update(ip).digest('hex').slice(0, 32),
  });
  if (error) {
    console.error('job post save failed', error.message);
    return NextResponse.json({ error: 'Could not save the post. Try again.' }, { status: 500 });
  }

  try {
    await t.sendMail({
      from: sender(),
      to: p.hrEmail,
      subject: `${code} is your Shortliz code to publish "${p.title}"`,
      text: `Hi ${p.hrName.split(/\s+/)[0]},\n\nYour code is ${code}. Enter it on Shortliz within 15 minutes to publish "${p.title}" at ${p.companyName}.\n\nIf you did not post this job, ignore this email and nothing will be published.\n\nShortliz`,
    });
  } catch (e) {
    console.error('job post code email failed', e instanceof Error ? e.message : 'unknown');
    return NextResponse.json({ error: 'Could not send the code to that email. Check the address.' }, { status: 502 });
  }
  return NextResponse.json({ ok: true, id });
}
