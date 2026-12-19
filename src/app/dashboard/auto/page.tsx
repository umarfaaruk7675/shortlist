import { createClient } from '@/lib/supabase/server';
import { AutoApplyForm, type PrefSeed } from '@/components/AutoApplyForm';

export const dynamic = 'force-dynamic';

export default async function AutoApply() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: p } = await supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle();

  const seed: PrefSeed = {
    titles: p?.titles ?? [],
    regions: p?.regions ?? [],
    levels: p?.levels ?? [],
    remoteOnly: p?.remote_only ?? false,
    minMatchScore: p?.min_match_score ?? 80,
    dailyCap: p?.daily_cap ?? 20,
    autoApply: p?.auto_apply ?? false,
    tailor: (p?.tailor as 'off' | 'reword') ?? 'reword',
    maxJobAgeDays: p?.max_job_age_days ?? 7,
    excludedCompanies: p?.excluded_companies ?? [],
  };

  return (
    <>
      <div className="banner">
        <div>
          <b>Set your filters once.</b>
          <span>
            Shortlist pulls fresh jobs each day, scores them against your resume, and lines up
            the ones that clear your threshold. Submitting them is not built yet — that step is
            still yours.
          </span>
        </div>
      </div>
      <AutoApplyForm seed={seed} />
    </>
  );
}
