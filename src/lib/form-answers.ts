/**
 * Questions on application forms that Shortliz could not answer from the
 * profile. Shared by the worker (which asks), the API (which checks the reply)
 * and the Tracker (which shows them).
 */

export type QuestionKind = 'text' | 'textarea' | 'number' | 'choice' | 'multi' | 'check';

export interface PendingQuestion {
  key: string;
  label: string;
  kind: QuestionKind;
  /** Offered choices. Empty for free text, or when the form's list is too long to read. */
  options: string[];
  /** Demographic or consent question: asked every time, never reused. */
  personal: boolean;
  /** Whether "use this for other companies" starts ticked. */
  reuse: boolean;
}

/** Demographic questions: never answered for the user, never remembered. */
export const EEO = /\b(gender|sex\b|race|racial|ethnic|ethnicity|hispanic|latino|veteran|disab|sexual orientation|pronoun|transgender|lgbt)/i;
/** The only consent delegated at sign-up: an employer's standard privacy notice. */
export const PRIVACY_ONLY = /(privacy (notice|policy|statement)|data (processing|protection)|gdpr|personal (data|information) (will be|is) (processed|used|stored))/i;
/** Anything else is the applicant's own decision. */
export const OTHER_CONSENT = /(background|criminal|credit|drug|reference|polic(e|ing) check|marketing|newsletter|promotional|text message|\bsms\b|whatsapp|talent (pool|community)|future (roles|opportunities)|certify|attest|true and (complete|accurate)|\bterms\b|conditions|arbitration|non.?compete)/i;
const CONSENT = /(consent|acknowledge|i agree|agree to|certify|attest|\bterms\b|arbitration|authori[sz]e\b)/i;

/** A question's identity: the same wording on two forms is the same question. */
export function questionKey(label: string): string {
  return label.toLowerCase().normalize('NFKC').replace(/\((required|optional)\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 300);
}

/** Must be decided afresh each time: demographics, consents, checks and declarations. */
export function isPersonal(label: string): boolean {
  return EEO.test(label) || CONSENT.test(label) || /(background|criminal|credit|drug|police) (check|screen|record|history|test)|convicted|felony/i.test(label);
}

/** Written for one employer ("Why us?"), so not offered for reuse by default. */
export function looksReusable(label: string, kind: QuestionKind): boolean {
  if (isPersonal(label) || kind === 'textarea') return false;
  return !/\b(why|motivat\w*|interest(s|ed)?|excite\w*|this (role|position|job|company|team)|our (company|team|product|mission)|work(ed)? (at|for) |cover letter|heard?|referr\w*|refer)\b/i.test(label);
}

/** Does this answer fit the question as it was asked? Returns the value to store. */
export function checkAnswer(q: PendingQuestion, value: string | string[]): string | null {
  const parts = (Array.isArray(value) ? value : [value]).map((v) => v.trim()).filter(Boolean);
  if (!parts.length) return null;
  if (q.kind === 'multi') return parts.every((p) => q.options.includes(p)) ? [...new Set(parts)].join('\n') : null;
  if (parts.length !== 1) return null;
  const v = parts[0]!;
  if (q.kind === 'check') return v === 'Yes' ? v : null;
  if (q.kind === 'choice' && q.options.length) return q.options.includes(v) ? v : null;
  if (q.kind === 'number') return /^-?\d+([.]\d+)?$/.test(v) ? v : null;
  return v.slice(0, 4000);
}
