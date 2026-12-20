/**
 * Keeps the original resume file for Profile's preview. Best effort: the
 * resume text is already saved, so a failure here only means Profile shows a
 * rendered copy instead of the file itself.
 */
export async function storeOriginal(file: File): Promise<void> {
  const name = file.name.toLowerCase();
  if (!name.endsWith('.pdf') && !name.endsWith('.docx') && file.type !== 'application/pdf') return;
  try {
    const body = new FormData();
    body.append('file', file);
    await fetch('/api/resume/file', { method: 'POST', body });
  } catch { /* best effort */ }
}
