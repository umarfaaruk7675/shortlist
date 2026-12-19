import { NextResponse, type NextRequest } from 'next/server';
import { rateLimit, clientIp } from '@/lib/ratelimit';
import { inventoryResume } from '@/lib/match/keywords';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Unauthenticated resume preview, for the landing page.
 *
 * Someone evaluating the product should be able to see what it makes of their
 * resume before creating an account. This parses the file, reports which
 * skills were recognised and how many live jobs mention them, and returns the
 * text for the browser to hold until they sign up.
 *
 * Nothing is written to the database. No account, no row, no file retained —
 * the text goes back to the browser and is forgotten here. That keeps an
 * open endpoint from becoming a place to accumulate strangers' resumes.
 *
 * Rate limited by IP, more tightly than the signed-in equivalent, because
 * there is no account behind it to hold responsible.
 */
export async function POST(request: NextRequest) {
  const ip = clientIp(request.headers);
  const limit = await rateLimit(`preview:${ip}`, 8, 3600);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many uploads from this network. Create an account to continue.' },
      { status: 429 }
    );
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get('file');
    if (f instanceof File) file = f;
  } catch {
    return NextResponse.json({ error: 'Expected a file upload' }, { status: 400 });
  }
  if (!file) return NextResponse.json({ error: 'No file received' }, { status: 400 });
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'That file is over 5 MB.' }, { status: 413 });
  }

  const name = file.name.toLowerCase();
  const kind =
    name.endsWith('.pdf') || file.type === 'application/pdf' ? 'pdf'
      : name.endsWith('.docx') ? 'docx'
      : name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/') ? 'text'
      : null;

  if (!kind) {
    return NextResponse.json(
      { error: 'Upload a PDF, a Word .docx, or plain text. Old .doc files are not supported.' },
      { status: 415 }
    );
  }

  let text = '';
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    if (kind === 'pdf') {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const doc = await getDocumentProxy(new Uint8Array(buf));
      const { text: pages } = await extractText(doc, { mergePages: true });
      text = Array.isArray(pages) ? pages.join('\n') : String(pages ?? '');
    } else if (kind === 'docx') {
      const mammoth = await import('mammoth');
      text = (await mammoth.extractRawText({ buffer: buf })).value;
    } else {
      text = buf.toString('utf-8');
    }
  } catch (err) {
    console.error('preview parse failed', err);
    return NextResponse.json(
      { error: 'Could not read that file. A scanned PDF has no selectable text to extract.' },
      { status: 422 }
    );
  }

  text = text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\s*[•▪◦‣]\s*/g, '\n- ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n').map((l) => l.trim()).join('\n')
    .trim();

  if (text.length < 120) {
    return NextResponse.json(
      { error: 'Almost no text came out of that file — it is probably a scan. Try a text-based PDF.' },
      { status: 422 }
    );
  }

  const skills = [...inventoryResume(text).keys()].sort();

  // How many live jobs name at least one of the top skills. A concrete number
  // is more persuasive than a claim, and it is trivially checkable.
  let matchingJobs: number | null = null;
  try {
    // PostgREST's or() filter splits on commas and parentheses, so a skill
    // such as "c++ (11)" or "ci/cd, git" would break the query. Strip them.
    const term = (skills[0] ?? '').replace(/[%_,()"\\]/g, ' ').trim();
    if (term) {
      const supabase = createAdminClient();
      const { count } = await supabase
        .from('jobs')
        .select('*', { count: 'estimated', head: true })
        .is('closed_at', null)
        .or(`description_text.ilike."%${term}%",title.ilike."%${term}%"`);
      matchingJobs = count ?? null;
    }
  } catch {
    matchingJobs = null;
  }

  return NextResponse.json({
    ok: true,
    text,
    characters: text.length,
    skills,
    matchingJobs,
  });
}
