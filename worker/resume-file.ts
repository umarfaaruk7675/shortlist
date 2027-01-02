/** The PDF an employer receives. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { renderResumePdf, unsupportedLetters } from '../src/lib/resume/pdf';
import type { ResumeData } from '../src/lib/resume/schema';
import { resumePdf } from './resume-pdf';

interface Source {
  storagePath: string | null;
  savedText: string;
  built: ResumeData | null;
  fullName: string;
  /** Reworded for this job. Leave out to send the resume as it is. */
  text?: string;
}

/**
 * The same file Profile shows: the builder version, else the PDF the user
 * uploaded, byte for byte. Only reworded or file-less text is laid out again.
 * Null when its letters cannot be drawn and there is no uploaded file.
 */
export async function resumeFor(db: SupabaseClient, { storagePath, savedText, built, fullName, text = savedText }: Source): Promise<Uint8Array | null> {
  const asSaved = text === savedText;
  if (asSaved && !built && storagePath?.endsWith('.pdf')) {
    const { data, error } = await db.storage.from('resumes').download(storagePath);
    const bytes = data ? new Uint8Array(await data.arrayBuffer()) : null;
    if (bytes && String.fromCharCode(...bytes.subarray(0, 4)) === '%PDF') return bytes;
    console.error('uploaded resume could not be read; using its text instead', error?.name ?? '');
  }
  if (unsupportedLetters(`${text} ${fullName}`).length) return null;
  return asSaved && built ? renderResumePdf(built) : resumePdf(text, fullName);
}
