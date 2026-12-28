/** The worker's stop reasons, one per line, in words for the user. */
export function needsYouLines(reason: string | null | undefined): string[] {
  return (reason ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => l.replace(/^No honest answer on file for "(.*?)"?$/, 'Needs your answer: $1'));
}

/** One line for a table: the first reason, and how many more there are. */
export function needsYouSummary(reason: string | null | undefined): string | null {
  const lines = needsYouLines(reason);
  if (!lines.length) return null;
  const first = lines[0]!.length > 110 ? `${lines[0]!.slice(0, 107)}...` : lines[0]!;
  return lines.length > 1 ? `${first} (and ${lines.length - 1} more)` : first;
}
