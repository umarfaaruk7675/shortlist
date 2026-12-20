import Link from 'next/link';
import { PencilLine } from 'lucide-react';
import { FadeIn } from '@/components/motion';
import { createClient, getUser } from '@/lib/supabase/server';
import { ResumePanel } from '@/components/ResumePanel';
import { ResumeView } from '@/components/ResumeView';
import { AutoApplyForm } from '@/components/AutoApplyForm';
import { prefSeed } from '@/lib/pref-seed';
import { resumeDataSchema } from '@/lib/resume/schema';
import { textToResumeData } from '@/lib/resume/from-text';

export const dynamic = 'force-dynamic';

interface WorkAuth {
  citizenship?: string[];
  countries?: { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis: string }[];
  answers?: Record<string, string>;
}

function yn(v: boolean | null) {
  return v === true ? 'Yes' : v === false ? 'No' : 'Not answered';
}

export default async function Profile() {
  const supabase = await createClient();
  const user = await getUser();

  const [{ data: profile }, { data: resume }, { data: prefs }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user!.id).maybeSingle(),
    supabase.from('resumes').select('id, label, parsed_text, parsed').eq('user_id', user!.id).eq('is_default', true).maybeSingle(),
    supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle(),
  ]);

  // Show the builder version when there is one, else the upload read into
  // the same layout.
  const built = resumeDataSchema.safeParse((resume?.parsed as { builder?: unknown } | null)?.builder);
  const hasResume = (resume?.parsed_text?.trim().length ?? 0) > 0;
  const view = built.success
    ? built.data
    : hasResume
      ? textToResumeData(resume!.parsed_text!, { email: user?.email ?? '', fullName: profile?.full_name ?? '' })
      : null;

  const wa: WorkAuth = (profile?.work_auth as WorkAuth) ?? {};
  const skills: string[] = Array.isArray((resume?.parsed as { skills?: string[] })?.skills)
    ? (resume!.parsed as { skills: string[] }).skills
    : [];

  const rows: [string, string][] = [
    ['Name', profile?.full_name || '\u2014'],
    ['Email', profile?.email || user?.email || '\u2014'],
    ['Phone', profile?.phone || '\u2014'],
    ['Address', [profile?.address_line, profile?.city, profile?.state, profile?.postal_code, profile?.country].filter(Boolean).join(', ') || '\u2014'],
    ['LinkedIn', profile?.linkedin_url || '\u2014'],
    ['Expected salary', profile?.expected_salary || '\u2014'],
    ['Citizenship', (wa.citizenship ?? []).join(', ') || '\u2014'],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Profile</h1>
          <p>Your resume and the details used to fill in application forms.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn btn-ghost btn-sm" href="/onboarding"><PencilLine /> Edit details</Link>
        </div>
      </div>

      <div className="split">
        <FadeIn className="card">
          <div className="card-head"><h2>Your resume</h2><span>{skills.length} SKILLS</span></div>
          <ResumePanel skills={skills} hasResume={hasResume}>{view && <ResumeView d={view} />}</ResumePanel>
        </FadeIn>

        <div className="split-side">
          <FadeIn className="card" delay={0.06}>
            <div className="card-head"><h2>Details</h2></div>
            <div className="card-body">
              <dl className="deflist">
                {rows.map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                ))}
              </dl>
            </div>
          </FadeIn>

          <FadeIn className="card" delay={0.12}>
            <div className="card-head"><h2>Work eligibility</h2></div>
            <div className="card-body">
              {(wa.countries ?? []).length === 0 && <p className="fine">No countries added yet.</p>}
              {(wa.countries ?? []).map((c) => (
                <div className="elig" key={c.country}>
                  <b>{c.country}</b>
                  <span>Authorised: {yn(c.authorized)}</span>
                  <span>Needs sponsorship: {yn(c.needsSponsorship)}</span>
                  {c.basis && <span>Basis: {c.basis}</span>}
                </div>
              ))}
              <p className="fine" style={{ marginTop: 14 }}>
                Veteran, gender, race and disability questions are never answered on your behalf.
              </p>
            </div>
          </FadeIn>
        </div>
      </div>

      <section id="auto-apply" className="profile-auto">
        <div className="sec-head"><h2>Auto apply</h2><p>When on, Shortliz applies to roles that fit you, up to your daily cap.</p></div>
        <AutoApplyForm seed={prefSeed(prefs)} mode="auto" />
      </section>
    </>
  );
}
