import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rescoreAfterResumeChange } from '@/lib/match/run';
import { rateLimit } from '@/lib/ratelimit';
import { inventoryResume } from '@/lib/match/keywords';
import { resumeDataSchema, resumeToText } from '@/lib/resume/schema';
import { addSkillToBuilder, addSkillToText, cleanSkill, withNote } from '@/lib/resume/add-skill';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * "I have this skill": many resumes are out of date, so a user can add a
 * skill a job asks for straight from the job page. It goes on their default
 * resume (the builder draft too, when there is one), so scoring, tailoring
 * and the PDF sent to employers all agree. Then matches are scored again.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`skill:${user.id}`, 30, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many changes in the last hour. Try again shortly.' }, { status: 429 });

  const body = (await request.json().catch(() => null)) as { skill?: unknown; note?: unknown } | null;
  const name = cleanSkill(body?.skill);
  if (!name) return NextResponse.json({ error: 'Pick a skill to add.' }, { status: 400 });
  // Where it was used is required: a skill with context is honest and reads
  // better to an employer than a bare keyword.
  if (typeof body?.note !== 'string' || body.note.trim().length < 3) {
    return NextResponse.json({ error: `Say where you used ${name}: a project, job or course.` }, { status: 400 });
  }
  const skill = withNote(name, body.note);

  const { data: resume, error } = await supabase
    .from('resumes').select('id, parsed_text, parsed').eq('user_id', user.id).eq('is_default', true).maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not read your resume.' }, { status: 500 });
  if (!resume?.parsed_text) return NextResponse.json({ error: 'Add a resume first, then add skills to it.' }, { status: 400 });

  const parsed = (resume.parsed ?? {}) as { builder?: unknown; skills?: string[] };
  let text: string;
  let builder: unknown = parsed.builder;
  const draft = parsed.builder ? resumeDataSchema.safeParse(parsed.builder) : null;
  if (draft?.success) {
    const next = addSkillToBuilder(draft.data, skill);
    builder = next;
    text = resumeToText(next);
  } else {
    text = addSkillToText(resume.parsed_text, skill);
  }
  if (text === resume.parsed_text) return NextResponse.json({ ok: true, added: false });

  const inventory = inventoryResume(text);
  const { error: upErr } = await supabase
    .from('resumes')
    // An uploaded PDF cannot be edited, so it no longer matches: stop sending it.
    .update({ storage_path: `inline:${user.id}`, parsed_text: text, parsed: { ...parsed, skills: [...inventory.keys()], ...(builder ? { builder } : {}) } })
    .eq('id', resume.id);
  if (upErr) return NextResponse.json({ error: 'Could not save the skill.' }, { status: 500 });

  await rescoreAfterResumeChange(createAdminClient(), user.id);
  return NextResponse.json({ ok: true, added: true });
}
