/** Letters, digits, dot, dash and underscore only, so every employer's form accepts it. */
export function cleanFileName(raw: string): string {
  return raw.replace(/\.(pdf|docx?|txt)\s*$/i, '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '_').replace(/^[._-]+|[._-]+$/g, '').slice(0, 80);
}

/** What the resume is called when it reaches an employer: the user's choice, else their own name. */
export function resumeFileName(fullName: string | null | undefined, chosen?: unknown): string {
  const own = typeof chosen === 'string' ? cleanFileName(chosen) : '';
  return `${own || `${cleanFileName(fullName ?? '') || 'My'}_Resume`}.pdf`;
}
