import { createHash } from 'node:crypto';
import type { FormField, NormalizedJob } from './types';
import { toPlainText } from '../match/keywords';

const REMOTE_RE = /\b(remote|work from home|wfh|distributed|anywhere)\b/i;
const HYBRID_RE = /\bhybrid\b/i;

export function detectRemote(location: string | null, workplaceType?: string | null): boolean {
  if (workplaceType && /remote/i.test(workplaceType)) return true;
  if (workplaceType && HYBRID_RE.test(workplaceType)) return false;
  return !!location && REMOTE_RE.test(location) && !HYBRID_RE.test(location);
}

/** Last comma-separated segment, when it looks like a country rather than a state code. */
export function guessCountry(location: string | null): string | null {
  if (!location) return null;
  const parts = location.split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const last = parts[parts.length - 1];
  if (/^[A-Z]{2}$/.test(last) && parts.length > 1) return null; // "Austin, TX"
  return last.length <= 56 ? last : null;
}

/**
 * Stable hash of the fields that matter. Re-ingesting an unchanged posting must
 * produce the same hash so we can skip rescoring it for every user.
 */
export function hashJob(parts: {
  title: string; descriptionText: string | null; location: string | null; applyUrl: string;
}): string {
  return createHash('sha256')
    .update([parts.title, parts.location ?? '', parts.applyUrl, parts.descriptionText ?? ''].join('\u0000'))
    .digest('hex')
    .slice(0, 32);
}

export function finalize(
  partial: Omit<NormalizedJob, 'contentHash' | 'descriptionText' | 'isRemote' | 'country'> & {
    descriptionHtml: string | null; descriptionText?: string | null; workplaceType?: string | null;
  }
): NormalizedJob {
  const descriptionText =
    partial.descriptionText ?? (partial.descriptionHtml ? toPlainText(partial.descriptionHtml) : null);

  return {
    ...partial,
    descriptionText,
    isRemote: detectRemote(partial.location, partial.workplaceType ?? null),
    country: guessCountry(partial.location),
    contentHash: hashJob({
      title: partial.title,
      descriptionText,
      location: partial.location,
      applyUrl: partial.applyUrl,
    }),
  };
}

/**
 * Greenhouse exposes its form as question groups, each holding one or more
 * fields. Anything we do not recognise is marked 'unknown' rather than guessed
 * at — the apply engine treats an unknown required field as a stop condition.
 */
export function mapGreenhouseQuestions(questions: unknown): { fields: FormField[]; known: boolean } {
  if (!Array.isArray(questions)) return { fields: [], known: false };

  const typeMap: Record<string, FormField['type']> = {
    input_text: 'text',
    textarea: 'textarea',
    input_file: 'file',
    multi_value_single_select: 'select',
    multi_value_multi_select: 'multiselect',
    boolean: 'boolean',
  };

  const fields: FormField[] = [];
  for (const q of questions as Array<Record<string, unknown>>) {
    const label = typeof q.label === 'string' ? q.label : '';
    const required = q.required === true;
    const inner = Array.isArray(q.fields) ? (q.fields as Array<Record<string, unknown>>) : [];
    for (const f of inner) {
      const rawType = typeof f.type === 'string' ? f.type : '';
      const values = Array.isArray(f.values) ? (f.values as Array<Record<string, unknown>>) : [];
      fields.push({
        name: typeof f.name === 'string' ? f.name : label,
        label,
        type: typeMap[rawType] ?? 'unknown',
        required,
        options: values.map((v) => ({ label: String(v.label ?? ''), value: String(v.value ?? '') })),
      });
    }
  }
  return { fields, known: fields.length > 0 };
}
