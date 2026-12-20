import type { PrefSeed } from '@/components/AutoApplyForm';

/** The form seed from a user_preferences row (or defaults when none yet). */
export function prefSeed(p: Record<string, unknown> | null | undefined): PrefSeed {
  return {
    titles: (p?.titles as string[]) ?? [],
    regions: (p?.regions as string[]) ?? [],
    levels: (p?.levels as string[]) ?? [],
    remoteOnly: (p?.remote_only as boolean) ?? false,
    minMatchScore: (p?.min_match_score as number) ?? 80,
    dailyCap: (p?.daily_cap as number) ?? 20,
    autoApply: (p?.auto_apply as boolean) ?? false,
    tailor: ((p?.tailor as 'off' | 'reword') ?? 'reword'),
    maxJobAgeDays: (p?.max_job_age_days as number) ?? 7,
    excludedCompanies: (p?.excluded_companies as string[]) ?? [],
    jobAlerts: (p?.job_alerts as boolean) ?? true,
  };
}
