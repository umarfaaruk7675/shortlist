import { createClient } from '@/lib/supabase/server';
import { SettingsForm } from '@/components/SettingsForm';

export const dynamic = 'force-dynamic';

export default async function Settings() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: prefs }, { data: resume }] = await Promise.all([
    supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle(),
    supabase.from('resumes').select('id, label, parsed_text').eq('is_default', true).maybeSingle(),
  ]);

  return (
    <>
      <div className="mh">
        <div><h1>Résumé &amp; filters</h1><p>What Shortlist looks for, and what it is allowed to say about you</p></div>
      </div>
      <SettingsForm
        initialResume={resume?.parsed_text ?? ''}
        initialPrefs={{
          titles: prefs?.titles ?? [],
          regions: prefs?.regions ?? [],
          remoteOnly: prefs?.remote_only ?? false,
          minMatchScore: prefs?.min_match_score ?? 80,
          dailyCap: prefs?.daily_cap ?? 20,
          autoApply: prefs?.auto_apply ?? false,
          tailor: (prefs?.tailor ?? 'reword') as 'off' | 'reword',
          maxJobAgeDays: prefs?.max_job_age_days ?? 7,
          excludedCompanies: prefs?.excluded_companies ?? [],
        }}
      />
    </>
  );
}
