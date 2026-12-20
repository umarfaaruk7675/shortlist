export type AtsProvider =
  | 'greenhouse' | 'lever' | 'ashby' | 'workable' | 'smartrecruiters' | 'recruitee' | 'workday' | 'amazon' | 'direct' | 'adzuna' | 'other';

export interface NormalizedJob {
  provider: AtsProvider;
  atsJobId: string;
  companyName: string;
  boardSlug: string;
  title: string;
  descriptionHtml: string | null;
  descriptionText: string | null;
  location: string | null;
  country: string | null;
  isRemote: boolean;
  department: string | null;
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  applyUrl: string;
  postedAt: string | null;
  contentHash: string;
}

/** A single field on an employer's application form. */
export interface FormField {
  name: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'multiselect' | 'file' | 'boolean' | 'unknown';
  required: boolean;
  options: Array<{ label: string; value: string }>;
}

export interface JobDetail extends NormalizedJob {
  fields: FormField[];
  /**
   * True when we could read the real form schema. When false the apply engine
   * must not guess: it discovers fields in the browser or escalates.
   */
  fieldsKnown: boolean;
}
