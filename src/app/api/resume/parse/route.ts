import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimit } from '@/lib/ratelimit';
import { inventoryResume } from '@/lib/match/keywords';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;

const ACCEPTED: Record<string, 'pdf' | 'docx' | 'text'> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'text',
  'text/markdown': 'text',
};

/** Tidy the ragged output a PDF extractor produces. */
function normalise(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    // A bullet glyph mid-line almost always means a line break was lost.
    .replace(/\s*[•▪◦‣]\s*/g, '\n- ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim();
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`parse:${user.id}`, 20, 3600);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many uploads in the last hour.' }, { status: 429 });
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
    return NextResponse.json({ error: 'That file is over 5 MB. A résumé should be far smaller.' }, { status: 413 });
  }

  // Trust the extension as much as the browser-reported type: some systems
  // send application/octet-stream for a perfectly ordinary PDF.
  const name = file.name.toLowerCase();
  const kind =
    ACCEPTED[file.type] ??
    (name.endsWith('.pdf') ? 'pdf'
      : name.endsWith('.docx') ? 'docx'
      : name.endsWith('.txt') || name.endsWith('.md') ? 'text'
      : null);

  if (!kind) {
    return NextResponse.json(
      { error: 'Upload a PDF, a Word .docx, or a plain text file. Old .doc files are not supported — export as PDF.' },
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
      const { value } = await mammoth.extractRawText({ buffer: buf });
      text = value;
    } else {
      text = buf.toString('utf-8');
    }
  } catch (err) {
    console.error('resume parse failed', err);
    return NextResponse.json(
      { error: 'Could not read that file. If it is a scanned PDF there is no text to extract — paste the text instead.' },
      { status: 422 }
    );
  }

  text = normalise(text);

  if (text.length < 120) {
    return NextResponse.json(
      {
        error:
          'Only ' + text.length + ' characters came out of that file. A scanned or image-only PDF has no selectable text — paste your résumé instead.',
      },
      { status: 422 }
    );
  }

  // Tell the user what we actually recognised, so a bad extraction is obvious
  // before it silently produces poor matches.
  const inventory = inventoryResume(text);

  return NextResponse.json({
    ok: true,
    text,
    characters: text.length,
    skillsDetected: [...inventory.keys()].sort(),
  });
}
