import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimit } from '@/lib/ratelimit';

export const runtime = 'nodejs';

const MAX_BYTES = 5 * 1024 * 1024;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Keeps the user's original resume file (PDF or .docx) in private storage so
 * Profile can show it exactly as uploaded. Called after the text was saved.
 * Everything goes through the user's own client, so storage policies decide
 * that a user only ever writes under their own folder.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const limit = await rateLimit(`resume-file:${user.id}`, 20, 3600);
  if (!limit.allowed) return NextResponse.json({ error: 'Too many uploads in the last hour.' }, { status: 429 });

  let file: File | null = null;
  try {
    const f = (await request.formData()).get('file');
    if (f instanceof File) file = f;
  } catch { /* handled below */ }
  if (!file) return NextResponse.json({ error: 'No file received' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'That file is over 5 MB.' }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Decide the type from the bytes, not the name the browser sent.
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // PK, a .docx is a zip
  if (!isPdf && !(isZip && file.name.toLowerCase().endsWith('.docx'))) {
    return NextResponse.json({ error: 'Only PDF and .docx files are kept.' }, { status: 415 });
  }
  const ext = isPdf ? 'pdf' : 'docx';
  const path = `${user.id}/resume.${ext}`;

  const { error: upErr } = await supabase.storage.from('resumes').upload(path, bytes, {
    contentType: isPdf ? 'application/pdf' : DOCX,
    upsert: true,
  });
  if (upErr) {
    console.error('resume file upload failed', upErr.message);
    return NextResponse.json({ error: 'Could not keep the file.' }, { status: 500 });
  }
  // Remove the other format so only the current file stays.
  await supabase.storage.from('resumes').remove([`${user.id}/resume.${isPdf ? 'docx' : 'pdf'}`]);

  const { error } = await supabase.from('resumes').update({ storage_path: path }).eq('user_id', user.id).eq('is_default', true);
  if (error) return NextResponse.json({ error: 'Could not link the file.' }, { status: 500 });
  return NextResponse.json({ ok: true, kind: ext });
}
