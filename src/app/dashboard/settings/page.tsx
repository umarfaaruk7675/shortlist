import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { ResumePanel } from '@/components/ResumePanel';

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
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: profile }, { data: resume }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user!.id).maybeSingle(),
    supabase.from('resumes').select('id, label, parsed_text, parsed').eq('is_default', true).maybeSingle(),
  ]);

  const wa: WorkAuth = (profile?.work_auth as WorkAuth) ?? {};
  const skills: string[] = Array.isArray((resume?.parsed as { skills?: string[] })?.skills)
    ? (resume!.parsed as { skills: string[] }).skills
    : [];

  const rows: [string, string][] = [
    ['Name', profile?.full_name || '—'],
    ['Email', profile?.email || user?.email || '—'],
    ['Phone', profile?.phone || '—'],
    ['Address', [profile?.address_line, profile?.city, profile?.state, profile?.postal_code, profile?.country].filter(Boolean).join(', ') || '—'],
    ['Expected salary', profile?.expected_salary || '—'],
    ['Citizenship', (wa.citizenship ?? []).join(', ') || '—'],
  ];

  return (
    <>
      <div className="sechead">
        <h2>Profile</h2>
        <Link className="mini" href="/onboarding">Edit details →</Link>
      </div>

      <div className="autowrap">
        <div className="card autopanel">
          <div className="ch"><h2>Your résumé</h2><span>{skills.length} SKILLS</span></div>
          <ResumePanel initial={resume?.parsed_text ?? ''} skills={skills} />
        </div>

        <div className="autoside">
          <div className="card">
            <div className="ch"><h2>Details</h2></div>
            <div className="autobody">
              <dl className="deflist">
                {rows.map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                ))}
              </dl>
            </div>
          </div>

          <div className="card">
            <div className="ch"><h2>Work eligibility</h2></div>
            <div className="autobody">
              {(wa.countries ?? []).length === 0 && <p className="ob-fine" style={{ marginTop: 0 }}>No countries added yet.</p>}
              {(wa.countries ?? []).map((c) => (
                <div className="elig" key={c.country}>
                  <b>{c.country}</b>
                  <span>Authorised: {yn(c.authorized)}</span>
                  <span>Needs sponsorship: {yn(c.needsSponsorship)}</span>
                  {c.basis && <span>Basis: {c.basis}</span>}
                </div>
              ))}
              <p className="ob-fine">
                Veteran, gender, race and disability questions are never answered on your behalf.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
