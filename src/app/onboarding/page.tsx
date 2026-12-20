import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient, getUser } from '@/lib/supabase/server';
import { Brand } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Onboarding, type OnboardingSeed } from '@/components/Onboarding';

export const dynamic = 'force-dynamic';

interface WorkAuth {
  citizenship?: string[];
  countries?: { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis: string }[];
  answers?: Record<string, string>;
}

export default async function OnboardingPage() {
  const supabase = await createClient();
  const user = await getUser();
  if (!user) redirect('/login');

  // Seed from whatever is already saved, so coming back here edits rather
  // than starts over.
  const [{ data: profile }, { data: prefs }, { count: resumeCount }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('user_preferences').select('*').eq('user_id', user.id).maybeSingle(),
    supabase.from('resumes').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
  ]);

  const wa: WorkAuth = (profile?.work_auth as WorkAuth) ?? {};

  const seed: OnboardingSeed = {
    fullName: profile?.full_name ?? '',
    phone: profile?.phone ?? '',
    addressLine: profile?.address_line ?? '',
    city: profile?.city ?? '',
    state: profile?.state ?? '',
    postalCode: profile?.postal_code ?? '',
    country: profile?.country ?? '',
    expectedSalary: profile?.expected_salary ?? '',
    linkedinUrl: profile?.linkedin_url ?? '',
    citizenship: wa.citizenship ?? [],
    workCountries: wa.countries ?? [],
    answers: wa.answers ?? {},
    titles: prefs?.titles ?? [],
    levels: prefs?.levels ?? [],
    remoteOnly: prefs?.remote_only ?? false,
    hasResume: (resumeCount ?? 0) > 0,
  };

  return (
    <>
      <div className="app">
        <div className="ob-top">
          <div className="ob-top-in">
            <Link href="/" aria-label="ShortlizAI home"><Brand /></Link>
            <span className="ob-top-right"><ThemeToggle /><span>{user.email}</span></span>
          </div>
        </div>
        <Onboarding seed={seed} />
      </div>
    </>
  );
}
