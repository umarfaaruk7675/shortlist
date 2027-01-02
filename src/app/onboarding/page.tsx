import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient, getUser } from '@/lib/supabase/server';
import { detailsFromResume, readDetails } from '@/lib/form-details';
import { resumeDataSchema } from '@/lib/resume/schema';
import { Brand } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Onboarding, type OnboardingSeed } from '@/components/Onboarding';

export const dynamic = 'force-dynamic';

interface WorkAuth {
  citizenship?: string[];
  countries?: { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis: string }[];
  answers?: Record<string, string>;
  details?: unknown;
}

export default async function OnboardingPage() {
  const supabase = await createClient();
  const user = await getUser();
  if (!user) redirect('/login');

  // Seed from whatever is already saved, so coming back here edits rather
  // than starts over.
  const [{ data: profile }, { data: prefs }, { data: resume }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('user_preferences').select('*').eq('user_id', user.id).maybeSingle(),
    supabase.from('resumes').select('parsed_text, parsed').eq('user_id', user.id).eq('is_default', true).maybeSingle(),
  ]);

  // Setup happens once. Afterwards every detail is edited in Profile.
  if (prefs?.onboarded_at) redirect('/dashboard/settings');

  const wa: WorkAuth = (profile?.work_auth as WorkAuth) ?? {};

  let fromResume: OnboardingSeed['fromResume'] = {};
  try {
    const built = resumeDataSchema.safeParse((resume?.parsed as { builder?: unknown } | null)?.builder);
    if (built.success) fromResume = detailsFromResume(built.data);
    else if (resume?.parsed_text) fromResume = detailsFromResume(resume.parsed_text);
  } catch (err) {
    console.error('reading details from the resume failed', err instanceof Error ? err.name : 'unknown');
  }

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
    hasResume: !!resume,
    details: readDetails(wa.details),
    fromResume,
    // A resume that is already saved is not asked for again.
    startStep: resume ? 1 : 0,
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
