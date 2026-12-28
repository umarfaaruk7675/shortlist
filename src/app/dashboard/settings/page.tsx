import Link from 'next/link';
import { PencilLine } from 'lucide-react';
import { FadeIn } from '@/components/motion';
import { createClient, getUser } from '@/lib/supabase/server';
import { ResumePanel } from '@/components/ResumePanel';
import { PdfPreview } from '@/components/PdfPreview';
import { DeleteAccount } from '@/components/DeleteAccount';
import { AutoApplyStatus } from '@/components/AutoApplyStatus';
import { Category } from '@/components/Category';
import { SavedAnswers, type SavedAnswer } from '@/components/SavedAnswers';
import { readDetails } from '@/lib/form-details';
import { AutoApplyForm } from '@/components/AutoApplyForm';
import { prefSeed } from '@/lib/pref-seed';
import { resumeDataSchema } from '@/lib/resume/schema';
import { textToResumeData } from '@/lib/resume/from-text';
import { inventoryResume } from '@/lib/match/keywords';

export const dynamic = 'force-dynamic';

interface WorkAuth {
  citizenship?: string[];
  countries?: { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis: string }[];
  answers?: Record<string, string>;
  details?: unknown;
}

function yn(v: boolean | null) {
  return v === true ? 'Yes' : v === false ? 'No' : 'Not answered';
}

export default async function Profile() {
  const supabase = await createClient();
  const user = await getUser();

  const [{ data: profile }, { data: resume }, { data: prefs }, { data: savedAnswers }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user!.id).maybeSingle(),
    supabase.from('resumes').select('id, label, parsed_text, parsed, storage_path').eq('user_id', user!.id).eq('is_default', true).maybeSingle(),
    supabase.from('user_preferences').select('*').eq('user_id', user!.id).maybeSingle(),
    supabase.from('saved_answers').select('question_key, question, answer').eq('user_id', user!.id).order('updated_at', { ascending: false }).limit(500).returns<SavedAnswer[]>(),
  ]);

  // Preview order: the builder version when there is one (it is the latest
  // edit), else the PDF the user uploaded exactly as it is, else a PDF
  // rendered from the resume text (old accounts, .docx or pasted text).
  const built = resumeDataSchema.safeParse((resume?.parsed as { builder?: unknown } | null)?.builder);
  const hasResume = (resume?.parsed_text?.trim().length ?? 0) > 0;
  const view = built.success
    ? built.data
    : hasResume
      ? textToResumeData(resume!.parsed_text!, { email: user?.email ?? '', fullName: profile?.full_name ?? '' })
      : null;
  const filePath = !built.success && resume?.storage_path?.endsWith('.pdf') ? resume.storage_path : null;
  const signed = filePath ? (await supabase.storage.from('resumes').createSignedUrl(filePath, 3600)).data?.signedUrl : null;
  const fileName = `${(view?.fullName || profile?.full_name || 'Resume').replace(/[^\p{L}\p{N} ]/gu, '').trim().replace(/\s+/g, '_')}_Resume.pdf`;

  const wa: WorkAuth = (profile?.work_auth as WorkAuth) ?? {};
  // Always read from the resume text with the current skill list, never a
  // list saved at upload time, so a fix to skill detection shows straight away.
  const skills: string[] = resume?.parsed_text ? [...inventoryResume(resume.parsed_text).keys()] : [];

  const rows: [string, string][] = [
    ['Name', profile?.full_name || '\u2014'],
    ['Email', profile?.email || user?.email || '\u2014'],
    ['Phone', profile?.phone || '\u2014'],
    ['Address', [profile?.address_line, profile?.city, profile?.state, profile?.postal_code, profile?.country].filter(Boolean).join(', ') || '\u2014'],
    ['LinkedIn', profile?.linkedin_url || '\u2014'],
    ['Expected salary', profile?.expected_salary || '\u2014'],
    ['Citizenship', (wa.citizenship ?? []).join(', ') || '\u2014'],
  ];

  const fd = readDetails(wa.details);
  const filled = Object.values(fd).filter(Boolean).length;
  const formRows: [string, string][] = ([
    ['Education', [fd.degree, fd.discipline, fd.school].filter(Boolean).join(', ')],
    ['Diploma', [fd.diplomaBranch, fd.diplomaSchool, fd.diploma && `${fd.diploma}%`, fd.diplomaYear].filter(Boolean).join(', ')],
    ['Class 12', [fd.class12School, fd.class12 && `${fd.class12}%`, fd.class12Year].filter(Boolean).join(', ')],
    ['Class 10', [fd.class10School, fd.class10 && `${fd.class10}%`, fd.class10Year].filter(Boolean).join(', ')],
    ['Experience', fd.workStatus === 'fresher' ? 'Fresher' : fd.experienceYears && `${fd.experienceYears} years`],
    ['Internship', fd.workStatus === 'fresher' ? [fd.internRole, fd.internCompany, fd.internMonths && `${fd.internMonths} months`].filter(Boolean).join(', ') : ''],
    ['Current job', fd.workStatus && fd.workStatus !== 'working' ? '' : [fd.currentTitle, fd.currentCompany].filter(Boolean).join(', ')],
    ['Notice period', fd.noticeDays && (fd.noticeDays === '0' ? 'Immediate' : `${fd.noticeDays} days`)],
    ['Languages', fd.languages],
  ] as [string, string][]).filter(([, v]) => v);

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
          <ResumePanel skills={skills} hasResume={hasResume}>{signed ? <PdfPreview src={signed} fileName={fileName} /> : view && <PdfPreview data={view} fileName={fileName} />}</ResumePanel>
        </FadeIn>

        <div className="split-side">
          <FadeIn className="cats" delay={0.06}>
            <Category group="profile" title="Contact and address" defaultOpen>
              <dl className="deflist">
                {rows.map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                ))}
              </dl>
            </Category>

            <Category group="profile" title="Work eligibility" note={(wa.countries ?? []).map((c) => c.country).slice(0, 2).join(', ') || 'Not set'}>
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
            </Category>

            <Category group="profile" title="Education and work" note={filled ? 'Added' : 'Not set'} done={filled > 0}>
              {formRows.length === 0
                ? <p className="fine">Schooling, notice period and other things forms ask for. Add them once so fewer applications stop to ask you.</p>
                : <dl className="deflist">{formRows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
              <Link className="btn btn-ghost btn-sm" style={{ marginTop: 14 }} href="/onboarding?step=details">{filled ? 'Edit' : 'Add details'}</Link>
            </Category>

            <Category group="profile" title="Saved answers" note={String(savedAnswers?.length ?? 0)}>
              <SavedAnswers initial={savedAnswers ?? []} />
            </Category>
          </FadeIn>
        </div>
      </div>

      <section id="auto-apply" className="profile-auto">
        <div className="sec-head"><h2>Auto apply</h2><p>When on, Shortliz applies to roles that fit you, up to your daily cap.</p></div>
        <AutoApplyStatus />
        <AutoApplyForm seed={prefSeed(prefs)} mode="auto" />
      </section>

      <DeleteAccount />
    </>
  );
}
