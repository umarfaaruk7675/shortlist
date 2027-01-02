import { createClient, getUser } from '@/lib/supabase/server';
import { ResumePanel } from '@/components/ResumePanel';
import { PdfPreview } from '@/components/PdfPreview';
import { DeleteAccount } from '@/components/DeleteAccount';
import { AutoApplyStatus } from '@/components/AutoApplyStatus';
import { ContactSection, DetailsSection, WorkSection } from '@/components/ProfileSections';
import { resumeFileName } from '@/lib/resume/file-name';
import { Category } from '@/components/Category';
import { SavedAnswers, type SavedAnswer } from '@/components/SavedAnswers';
import { detailsFromResume, readDetails, type FormDetails } from '@/lib/form-details';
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
  resumeFile?: string;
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

  const wa: WorkAuth = (profile?.work_auth as WorkAuth) ?? {};
  const fileName = resumeFileName(profile?.full_name || view?.fullName, wa.resumeFile);
  // Always read from the resume text with the current skill list, never a
  // list saved at upload time, so a fix to skill detection shows straight away.
  const skills: string[] = resume?.parsed_text ? [...inventoryResume(resume.parsed_text).keys()] : [];

  let fromResume: Partial<FormDetails> = {};
  try { if (hasResume) fromResume = detailsFromResume(built.success ? built.data : resume!.parsed_text!); } catch { /* the user can type them */ }

  return (
    <>
      <header className="v2-head">
        <h1>Profile</h1>
        <p>Used to fill in application forms for you.</p>
      </header>

      <div className="cats v2-panel">
        <Category group="profile" title="Resume" note={hasResume ? `${skills.length} skills` : 'Not added'} done={hasResume} defaultOpen={!hasResume}>
          <ResumePanel skills={skills} hasResume={hasResume} fileName={fileName} ownPdf={!!filePath}>{signed ? <PdfPreview src={signed} fileName={fileName} /> : view && <PdfPreview data={view} fileName={fileName} />}</ResumePanel>
        </Category>

        <ContactSection
          email={user?.email ?? profile?.email ?? ''}
          seed={{
            fullName: profile?.full_name ?? '', phone: profile?.phone ?? '', addressLine: profile?.address_line ?? '', city: profile?.city ?? '',
            state: profile?.state ?? '', postalCode: profile?.postal_code ?? '', country: profile?.country ?? '',
            expectedSalary: profile?.expected_salary ?? '', linkedinUrl: profile?.linkedin_url ?? '',
          }}
        />
        <WorkSection citizenship={wa.citizenship ?? []} countries={wa.countries ?? []} answers={wa.answers ?? {}} />
        <DetailsSection seed={readDetails(wa.details)} fromResume={fromResume} />

        <Category group="profile" title="Saved answers" note={String(savedAnswers?.length ?? 0)}>
          <SavedAnswers initial={savedAnswers ?? []} />
        </Category>
      </div>

      <section id="auto-apply" className="v2-block">
        <div className="sec-head"><h2>Auto apply</h2><p>Finds roles that fit you and gets each application ready to send.</p></div>
        <AutoApplyStatus />
        <AutoApplyForm seed={prefSeed(prefs)} mode="auto" />
      </section>

      <section className="v2-block cats"><DeleteAccount /></section>
    </>
  );
}
