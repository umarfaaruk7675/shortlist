import Link from 'next/link';
import { ArrowRight, CircleCheck, Code, FileSearch, ListChecks, ShieldCheck, Hand, Target } from 'lucide-react';
import { HeroUpload } from '@/components/HeroUpload';
import { HeroShot } from '@/components/HeroShot';
import { HowItWorks } from '@/components/HowItWorks';
import { Pricing } from '@/components/Pricing';
import { Faq } from '@/components/Faq';
import { Logo, Wordmark } from '@/components/Brand';
import { SiteNav } from '@/components/SiteNav';
import { CountUp, FadeIn, Rise, Stagger, StaggerItem } from '@/components/motion';
import { getPublicStats } from '@/lib/stats';

// Rendered per request so the stats band shows the catalogue as it is now.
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
    'Hard requirements you can evidence count for 55%, title fit for 20%, nice-to-haves for 15%, and years of experience for 10%. No AI model is involved, so the same job and resume always give the same number, with the covered and missing keywords listed beside it.',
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

const FEATURES = [
  { icon: FileSearch, cls: 'wide', title: 'Reads the real requirements', body: 'Separates hard requirements from nice-to-haves, so a tool mentioned in the benefits section never counts as a must.', chips: ['requirements', 'nice-to-have', 'benefits ignored'] },
  { icon: Target, cls: 'narrow feat-dark', title: 'Keywords in their words', body: 'If the posting says \u201cCI/CD\u201d, your resume says CI/CD. ATS filters match literally.' },
  { icon: ShieldCheck, cls: 'narrow', title: 'Never invents experience', body: 'Every rewrite is checked against your original before it can be used.' },
  { icon: Hand, cls: 'wide', title: 'Stops when it should', body: 'Missing a hard requirement, or a form asks something only you can answer? The application is held for you, with the reason shown.', chips: ['unmet requirement', 'human check', 'unknown answer'] },
];

export default async function Landing() {
  const stats = await getPublicStats();

  return (
    <div className="site">
      <SiteNav />

      {/* ---------------- hero ---------------- */}
      <section className="hero">
        <div className="hero-bg" aria-hidden="true">
          <span className="blob blob-a" />
          <span className="blob blob-b" />
        </div>
        <div className="container">
          <Rise>
            <span className="eyebrow"><span className="pip">New</span> Reads the job description, not just the title</span>
          </Rise>
          <Rise delay={0.08}>
            <h1 className="h1">Be first to every job that <em>actually fits</em> you.</h1>
          </Rise>
          <Rise delay={0.16}>
            <p className="lede">
              Shortliz reads {stats && stats.boards > 0 ? stats.boards.toLocaleString('en-US') : 'over a thousand'} company
              career pages every day, scores each new role against your real experience, and shows you its reasoning.
            </p>
          </Rise>
          <Rise delay={0.24}>
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" href="/login?mode=signup">Get started free <ArrowRight className="arrow" /></Link>
              <a className="btn btn-ghost btn-lg" href="#how">See how it works</a>
            </div>
            <div className="hero-micro">
              <span><CircleCheck /> Free to start</span>
              <span><CircleCheck /> No card needed</span>
              <span><CircleCheck /> Never invents skills</span>
            </div>
          </Rise>
          <Rise delay={0.34}>
            <HeroUpload />
          </Rise>
        </div>
        <HeroShot />
      </section>

      {/* ---------------- live numbers ---------------- */}
      {stats && stats.jobs > 0 && (
        <section className="section-tight">
          <div className="container">
            <Stagger className="stats">
              <StaggerItem className="stat"><b><CountUp value={stats.jobs} /></b><span>open roles right now</span></StaggerItem>
              <StaggerItem className="stat"><b><CountUp value={stats.boards} /></b><span>career pages watched</span></StaggerItem>
              <StaggerItem className="stat"><b><CountUp value={stats.freshThisWeek} /></b><span>posted in the last 7 days</span></StaggerItem>
              <StaggerItem className="stat"><b><CountUp value={stats.remote} /></b><span>open to remote</span></StaggerItem>
            </Stagger>
            <p className="stats-note">Counted live from the database, refreshed every few minutes.</p>
          </div>
        </section>
      )}

      {/* ---------------- how it works ---------------- */}
      <section className="section" id="how">
        <div className="container">
          <FadeIn className="section-head">
            <div className="kicker">How it works</div>
            <h2 className="h2">Four steps. One agent. <em>Zero spreadsheets.</em></h2>
            <p className="lede">From thousands of postings to the handful worth your time, with every decision shown.</p>
          </FadeIn>
          <FadeIn delay={0.1}>
            <HowItWorks boards={stats?.boards ?? 1392} jobs={stats?.jobs ?? 64000} />
          </FadeIn>
        </div>
      </section>

      {/* ---------------- features ---------------- */}
      <section className="section" id="features" style={{ paddingTop: 0 }}>
        <div className="container">
          <FadeIn className="section-head">
            <div className="kicker">Why it reads first</div>
            <h2 className="h2">Most tools spray. This one <em>checks first.</em></h2>
          </FadeIn>
          <Stagger className="bento">
            {FEATURES.map((f) => (
              <StaggerItem key={f.title} className={`feat ${f.cls}`}>
                <div className="feat-icon"><f.icon /></div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                {f.chips && <div className="chips">{f.chips.map((c, i) => <span key={c} className={`kw${i === 0 ? ' kw-y' : ''}`}>{c}</span>)}</div>}
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      {/* ---------------- pricing ---------------- */}
      <section className="section" id="pricing" style={{ background: 'var(--canvas)' }}>
        <div className="container"><Pricing /></div>
      </section>

      {/* ---------------- faq ---------------- */}
      <section className="section" id="faq">
        <div className="container">
          <div className="faq">
            <FadeIn className="faq-side">
              <div className="kicker">FAQ</div>
              <h2 className="h2">Questions, <em>answered.</em></h2>
              <p className="lede">
                Something else on your mind? The code is open on{' '}
                <a className="link" href={REPO} target="_blank" rel="noopener noreferrer">GitHub</a>.
              </p>
            </FadeIn>
            <Faq items={FAQ} />
          </div>
        </div>
      </section>

      {/* ---------------- closing ---------------- */}
      <FadeIn>
        <section className="closer">
          <h2 className="h2">Your next role is already posted.</h2>
          <p>Upload your resume once and let Shortliz find the roles that actually fit.</p>
          <Link className="btn btn-ghost btn-lg" href="/login?mode=signup">Get started free <ArrowRight className="arrow" /></Link>
        </section>
      </FadeIn>

      <footer className="foot">
        <div className="container">
          <div className="foot-grid">
            <div className="foot-brand">
              <Link className="brandlink" href="/"><Logo size={22} /><Wordmark /></Link>
              <p>An honest agent for job applications. It reads the posting, scores it against what you have actually done, and tells you when it cannot help.</p>
            </div>
            <div className="foot-col">
              <h4>Product</h4>
              <a href="#how">How it works</a>
              <a href="#features">Features</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">FAQ</a>
            </div>
            <div className="foot-col">
              <h4>Account</h4>
              <Link href="/login">Log in</Link>
              <Link href="/login?mode=signup">Create an account</Link>
              <Link href="/post-job">Post a job (free)</Link>
              <Link href="/privacy">Privacy policy</Link>
              <Link href="/terms">Terms of use</Link>
            </div>
            <div className="foot-col">
              <h4>Open source</h4>
              <a href={REPO} target="_blank" rel="noopener noreferrer"><Code size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: -2 }} />Source code</a>
              <a href={`${REPO}#readme`} target="_blank" rel="noopener noreferrer"><ListChecks size={14} style={{ display: 'inline', marginRight: 6, verticalAlign: -2 }} />What is built</a>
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
