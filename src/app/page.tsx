import Link from 'next/link';
import { HeroUpload } from '@/components/HeroUpload';
import { Pricing } from '@/components/Pricing';
import { Faq } from '@/components/Faq';
import { Logo, Wordmark } from '@/components/Brand';
import { SiteNav } from '@/components/SiteNav';
import { getPublicStats } from '@/lib/stats';

// Rendered per request so the numbers show the catalogue as it is now.
export const dynamic = 'force-dynamic';

const REPO = 'https://github.com/umarfaaruk7675/shortlist';

const FAQ: [string, string][] = [
  [
    'Where do the jobs come from?',
    'Straight from employers\u2019 own career pages, through the public job-board APIs that Greenhouse, Lever and Ashby publish. No job board sits in between, so every apply link goes to the employer, and a role that closes disappears instead of lingering for weeks.',
  ],
  [
    'Does it apply to jobs automatically?',
    'Yes, once you switch on Auto apply. Roles that clear your score and every hard requirement are filled in and sent on the employer\u2019s own Greenhouse, Lever or Ashby form, up to your daily cap. If a form needs a login, a human check, or an answer that is not in your profile, it stops and leaves that one for you.',
  ],
  [
    'Will it lie on my resume?',
    'No, and that is enforced in code. After a resume is tailored it is compared with your original. If a skill appears that you never claimed, the rewrite is discarded and your resume is sent as written.',
  ],
  [
    'What does the match score mean?',
    'Hard requirements you can evidence count for 50%, years of experience for 25%, title fit for 15%, and nice-to-haves for 10%. No AI model is involved, so the same job and resume always give the same number, with the covered and missing keywords listed beside it.',
  ],
  [
    'Will it answer questions about my race, gender or disability?',
    'Never. Those questions are left blank for you to answer yourself if you choose to.',
  ],
  [
    'Is my resume used to train anything?',
    'No. It is stored against your account and readable only by you, enforced by row-level security in the database. It is sent to a language model only to tailor it for a specific job, and only while tailoring is switched on.',
  ],
  [
    'Do I need an account to try it?',
    'No. Drop a resume at the top of this page and it shows which skills it recognised and roughly how many live roles mention them. Nothing is stored until you sign up.',
  ],
];

const STEPS = [
  { title: 'Add your resume', body: 'Upload a PDF or Word file, or build one here.' },
  { title: 'See what fits', body: 'Every new job description is compared with your resume and scored.' },
  { title: 'Apply', body: 'Apply yourself, or switch on Auto apply for jobs above your score.' },
  { title: 'Track it', body: 'See what was sent, and answer the few questions only you can.' },
];

const POINTS = [
  { title: 'Reads the whole job description', body: 'It separates must-haves from nice-to-haves, so a job fits because of the work and not only its title.' },
  { title: 'Never invents experience', body: 'If a reworded resume gains a skill you did not claim, that version is thrown away.' },
  { title: 'Shows its reasons', body: 'Each score lists the skills you have and the ones you are missing.' },
  { title: 'Stops when it should', body: 'A login, a human check or a question it cannot answer is left for you.' },
];

const EXAMPLE = [
  { score: 91, title: 'Machine Learning Engineer', where: 'Northwind Labs \u00b7 Remote', have: 'Python, PyTorch, NLP', miss: '' },
  { score: 84, title: 'Data Analyst', where: 'Harbor Health \u00b7 Hyderabad', have: 'SQL, Tableau, Python', miss: 'dbt' },
  { score: 62, title: 'Backend Engineer', where: 'Fieldnote \u00b7 Bengaluru', have: 'Python, REST APIs', miss: 'Go, Kubernetes' },
];

export default async function Landing() {
  const stats = await getPublicStats();
  const n = (v: number) => v.toLocaleString('en-US');

  return (
    <div className="site">
      <SiteNav />

      <main>
        <section className="hero">
          <div className="container hero-in">
            <div>
              <h1 className="h1">Find jobs that fit you, and apply faster.</h1>
              <p className="lede">
                Shortliz checks {stats && stats.boards > 0 ? n(stats.boards) : 'over a thousand'} company career pages
                every day, compares each job with your resume, and fills in the application for you.
              </p>
              <div className="hero-cta">
                <Link className="btn btn-primary btn-lg" href="/login?mode=signup">Get started free</Link>
                <a className="btn btn-ghost btn-lg" href="#how">How it works</a>
              </div>
              <p className="fine">Free to start. No card needed.</p>
            </div>
            <HeroUpload />
          </div>
        </section>

        {stats && stats.jobs > 0 && (
          <div className="container">
            <div className="stats">
              <div><b>{n(stats.jobs)}</b><span>open roles now</span></div>
              <div><b>{n(stats.boards)}</b><span>career pages checked</span></div>
              <div><b>{n(stats.freshThisWeek)}</b><span>posted in the last 7 days</span></div>
              <div><b>{n(stats.remote)}</b><span>open to remote</span></div>
            </div>
          </div>
        )}

        <section className="section" id="how">
          <div className="container">
            <h2 className="h2">How it works</h2>
            <ol className="steps">{STEPS.map((x) => <li key={x.title}><h3>{x.title}</h3><p>{x.body}</p></li>)}</ol>
            <div className="example">
              <h3 className="h3">What your matches look like</h3>
              <p className="fine">Example data, not real openings.</p>
              <ul className="v2-list">
                {EXAMPLE.map((e) => (
                  <li className="mrow" key={e.title}>
                    <span className={`mrow-score${e.score >= 80 ? ' hi' : ''}`}>{e.score}<i>%</i></span>
                    <div className="mrow-main">
                      <h3>{e.title}</h3>
                      <p>{e.where}</p>
                      <p className="mrow-why">You have {e.have}{e.miss && <span>. Missing {e.miss}</span>}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <h2 className="h2">What makes it different</h2>
            <div className="points">{POINTS.map((x) => <div key={x.title}><h3>{x.title}</h3><p>{x.body}</p></div>)}</div>
          </div>
        </section>

        <section className="section" id="pricing"><div className="container"><Pricing /></div></section>

        <section className="section" id="faq">
          <div className="container faq">
            <div>
              <h2 className="h2">Questions</h2>
              <p>The code is open on <a className="link" href={REPO} target="_blank" rel="noopener noreferrer">GitHub</a>.</p>
            </div>
            <Faq items={FAQ} />
          </div>
        </section>

        <div className="container">
          <section className="closer">
            <h2 className="h2">Your next role may already be posted.</h2>
            <Link className="btn btn-primary btn-lg" href="/login?mode=signup">Get started free</Link>
          </section>
        </div>
      </main>

      <footer className="foot">
        <div className="container">
          <div className="foot-grid">
            <div className="foot-brand">
              <Link className="brandlink" href="/"><Logo size={22} /><Wordmark /></Link>
              <p>Honest help with job applications.</p>
            </div>
            <div className="foot-col">
              <h4>Product</h4>
              <a href="#how">How it works</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">FAQ</a>
            </div>
            <div className="foot-col">
              <h4>Account</h4>
              <Link href="/login">Log in</Link>
              <Link href="/login?mode=signup">Create an account</Link>
              <Link href="/post-job">Post a job</Link>
            </div>
            <div className="foot-col">
              <h4>Legal</h4>
              <Link href="/privacy">Privacy policy</Link>
              <Link href="/terms">Terms of use</Link>
              <a href={REPO} target="_blank" rel="noopener noreferrer">Source code</a>
            </div>
          </div>
          <div className="foot-note">
            <span>© {new Date().getFullYear()} Shortliz</span>
            <span>Not affiliated with Greenhouse, Lever or Ashby. Shortliz does not promise interviews or offers.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
