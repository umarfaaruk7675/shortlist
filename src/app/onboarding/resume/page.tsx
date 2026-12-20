import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient, getUser } from '@/lib/supabase/server';
import { Brand } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';
import { safeNext } from '@/lib/safe-next';
import { ResumeBuilder } from '@/components/ResumeBuilder';
import { emptyResume, resumeDataSchema, type ResumeData } from '@/lib/resume/schema';
import { textToResumeData } from '@/lib/resume/from-text';

export const dynamic = 'force-dynamic';

export default async function ResumeBuilderPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const supabase = await createClient();
  const user = await getUser();
  if (!user) redirect('/login?next=/onboarding/resume');

  const [{ data: profile }, { data: resume }] = await Promise.all([
    supabase.from('profiles').select('full_name, phone, city, state, country, linkedin_url, website_url').eq('id', user.id).maybeSingle(),
    supabase.from('resumes').select('parsed, parsed_text').eq('user_id', user.id).eq('is_default', true).maybeSingle(),
  ]);

  // Edit the saved builder resume if there is one; else the uploaded resume,
  // read into the builder's fields; else start from the profile.
  const saved = resumeDataSchema.safeParse((resume?.parsed as { builder?: unknown } | null)?.builder);
  const profileSeed = {
    fullName: profile?.full_name ?? '',
    email: user.email ?? '',
    phone: profile?.phone ?? '',
    linkedin: profile?.linkedin_url ?? '',
  };
  const fromUpload = !saved.success && (resume?.parsed_text?.trim().length ?? 0) > 120
    ? textToResumeData(resume!.parsed_text!, profileSeed)
    : null;
  if (fromUpload) {
    // Contact details the user confirmed in setup beat what was read from a PDF.
    fromUpload.fullName = profile?.full_name || fromUpload.fullName;
    fromUpload.email = fromUpload.email || user.email || '';
    fromUpload.phone = profile?.phone || fromUpload.phone;
    fromUpload.linkedin = profile?.linkedin_url || fromUpload.linkedin;
    fromUpload.location = fromUpload.location || [profile?.city, profile?.state, profile?.country].filter(Boolean).join(', ');
  }
  const initial: ResumeData = saved.success
    ? saved.data
    : fromUpload ?? emptyResume({
        fullName: profile?.full_name ?? '',
        email: user.email ?? '',
        phone: profile?.phone ?? '',
        location: [profile?.city, profile?.state, profile?.country].filter(Boolean).join(', '),
        linkedin: profile?.linkedin_url ?? '',
        website: profile?.website_url ?? '',
      });

  const back = safeNext(next, '/onboarding');

  return (
    <div className="app">
      <div className="ob-top">
        <div className="ob-top-in rb-top">
          <Link href="/" aria-label="ShortlizAI home"><Brand /></Link>
          <span className="ob-top-right"><ThemeToggle /><Link className="btn btn-quiet btn-sm" href={back}>Back</Link></span>
        </div>
      </div>
      <ResumeBuilder initial={initial} userKey={user.id} next={back} />
    </div>
  );
}
