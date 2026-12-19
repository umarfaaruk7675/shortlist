import Link from 'next/link';
import { Motion } from '@/components/Motion';
import { HeroUpload } from '@/components/HeroUpload';
import { Pipeline } from '@/components/Pipeline';
import { Pricing } from '@/components/Pricing';
import { Logo } from '@/components/Brand';
import { getPublicStats } from '@/lib/stats';

// Rendered per request, not prerendered at build. The stats band is meant to
// show the catalogue as it is right now; baked at build time it froze at
// whatever the numbers were when the deploy ran.
export const dynamic = 'force-dynamic';

const FAQ: [string, string][] = [
  [
    'Where do the jobs come from?',
    'Straight from employers\u2019 own career pages, through the public job-board APIs that Greenhouse, Lever and Ashby publish so those pages can render. No job board sits in between, which is why every apply link goes to the employer rather than an aggregator, and why a role that has closed disappears instead of lingering for weeks.',
  ],
  [
    'Can it apply to jobs automatically?',
    'Not yet, and it would be easy to imply otherwise. Discovery, scoring and tailoring run today. The worker that fills an employer\u2019s form and presses submit is still being built, because no major applicant tracking system lets a third party submit through an API \u2014 it has to be done in a browser, carefully. Until it ships, Shortlist finds and ranks the roles and the last click is yours.',
  ],
  [
    'Will it lie on my r\u00e9sum\u00e9 to get more interviews?',
    'No, and that is enforced in code rather than promised. After a r\u00e9sum\u00e9 is tailored it is re-read and compared with your original. If a skill appears that you never claimed, the rewrite is discarded and your r\u00e9sum\u00e9 is sent as written. A r\u00e9sum\u00e9 claiming Kubernetes fails the first screening call anyway.',
  ],
  [
    'What does the match score actually mean?',
    'It weighs hard requirements you can evidence at 55%, nice-to-haves at 15%, how well the title matches your background at 20%, and years against the stated bar at 10%. No model is involved, so the same job and r\u00e9sum\u00e9 always give the same number, and the covered and missing keywords are listed beside it.',
  ],
  [
    'How does it know a requirement from a nice-to-have?',
    'By reading the posting\u2019s structure, not just its words. Requirement sections are identified by their headings, and a line hedged with \u201cideally\u201d or \u201cbonus\u201d is demoted on its own rather than demoting everything under it. Where a line offers a choice \u2014 \u201cPostman or REST Assured\u201d \u2014 it counts as one requirement, not two.',
  ],
  [
    'What happens when a form asks something odd?',
    'It stops. An unmet hard requirement, a question with no honest answer in your r\u00e9sum\u00e9, or a human-verification step each hold the application and tell you which it was. It does not guess on your behalf and it does not try to defeat a bot check.',
  ],
  [
    'Will it answer questions about my race, gender or disability?',
    'Never. Those questions are left blank for you to answer yourself if you choose to. Employers are required to ask them; nothing requires an agent to answer them for you.',
  ],
  [
    'Could it apply to the same job twice?',
    'No. One application per person per job is a unique constraint in the database, so a retry storm or a duplicated worker physically cannot produce a second submission.',
  ],
  [
    'Is my r\u00e9sum\u00e9 used to train anything?',
    'No. It is stored against your account and readable only by you \u2014 enforced by row-level security in the database rather than by application code. It is sent to a language model only to tailor it for one specific job, and only while you leave tailoring switched on.',
  ],
  [
    'Do I need an account to try it?',
    'No. Drop a r\u00e9sum\u00e9 on this page and it will tell you which skills it recognised and roughly how many live roles mention them. Nothing is stored until you sign up.',
  ],
  [
    'How often does the catalogue refresh?',
    'Once a day at the moment. That is the ceiling on the free hosting plan rather than a limit in the code \u2014 the ingest is built to rotate through boards on a time budget and could run every few hours on a paid plan.',
  ],
  [
    'Is there a free plan?',
    'Yes, and billing is not switched on at all today, so every account is on it. The limit is applications sent, never jobs you can see.',
  ],
];

export default async function Landing() {
  const stats = await getPublicStats();
  const n = (v: number) => v.toLocaleString('en-US');

  return (
    <>
      <Motion />

      <header className="topbar2">
        <div className="topbar2-in">
          <Link className="brandlink" href="/"><Logo size={21} /><span className="brand-word">Shortlist</span></Link>
          <nav className="topbar2-nav">
            <a href="#how">How it works</a>
            <a href="#scoring">Scoring</a>
            <a href="#pricing">Pricing</a>
            <a href="#limits">What it won&apos;t do</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="topbar2-cta">
            <Link className="btn-ghost" href="/login">Log in</Link>
            <Link className="btn-dark" href="/login">Get started</Link>
          </div>
        </div>
      </header>

      {/* ---------------- hero ---------------- */}
      <section className="hero2">
        <div className="hero2-in">
          <div className="hero2-copy">
            <span className="eyebrow"><span className="dot" /> Reads the job description, not just the title</span>
            <h1>Be first to every job that <em>actually</em> fits you.</h1>
            <p className="sub">
              Shortlist reads {stats ? n(stats.boards) : 'over a thousand'} company career pages every
              day, scores each new role against your real experience, and shows you its reasoning —
              not just a number.
            </p>
            <div className="cta">
              <Link className="btn-dark big" href="/login">Get started</Link>
              <a className="btn-ghost big" href="#how">See how it works</a>
            </div>
            <p className="micro">Free to start. No card. Your résumé is never invented on.</p>
          </div>

          <div className="hero2-panel">
            <HeroUpload />
            <div className="hero2-or"><span>or</span></div>
            <p className="hero2-note">
              <b>No sign-up to try it.</b> You get back the skills it recognised and how many live
              roles mention them. Nothing is stored until you make an account.
            </p>
            <Link className="btn-dark wide2" href="/login">Create an account</Link>
          </div>
        </div>
      </section>

      {/* ---------------- product shot ---------------- */}
      <div className="stage">
        <span className="float float-a" aria-hidden="true" />
        <span className="float float-b" aria-hidden="true" />
        <div className="shot">
          <div className="sbar"><span className="tl" /><span className="tl" /><span className="tl" /></div>
          <div className="sbody">
            <aside className="sside">
              <div className="sl">Pipeline</div>
              <div className="si sel">Matches <span className="sc">34</span></div>
              <div className="si">Queue <span className="sc">8</span></div>
              <div className="si">Held <span className="sc">5</span></div>
              <div className="sl">You</div>
              <div className="si">Résumé</div>
              <div className="si">Filters</div>
            </aside>
            <div className="smain">
              <div className="kpis">
                <div className="kpi"><div className="k">Applied</div><div className="v">126</div><div className="d">+18 this week</div></div>
                <div className="kpi"><div className="k">Replies</div><div className="v">11</div><div className="d">8.7% rate</div></div>
                <div className="kpi"><div className="k">Avg match</div><div className="v">84</div><div className="d">threshold 80</div></div>
              </div>
              <div className="row"><span className="lg">LN</span><span className="rt"><b>Senior QA Automation Engineer</b><span>Linear · Remote</span></span><span className="sco s-hi">91</span><span className="pil p-ok">Applied</span></div>
              <div className="row"><span className="lg">ST</span><span className="rt"><b>SDET, Platform</b><span>Stripe · Bengaluru</span></span><span className="sco s-hi">86</span><span className="pil p-ok">Applied</span></div>
              <div className="row"><span className="lg">FG</span><span className="rt"><b>Test Automation Lead</b><span>Figma · Remote</span></span><span className="sco s-md">73</span><span className="pil p-hd">Held</span></div>
            </div>
          </div>
        </div>
      </div>

      {/* ---------------- live numbers ---------------- */}
      {stats && (
        <section className="rule-sec">
          <div className="wrap2">
            <div className="eyebrow-sm">Right now, in the catalogue.</div>
            <div className="statrow">
              <div className="statcell reveal"><b>{n(stats.jobs)}</b><span>open roles, live this second</span></div>
              <div className="statcell reveal"><b>{n(stats.boards)}</b><span>company career pages watched</span></div>
              <div className="statcell reveal"><b>{n(stats.freshThisWeek)}</b><span>posted in the last 7 days</span></div>
              <div className="statcell reveal"><b>{n(stats.remote)}</b><span>open to remote</span></div>
            </div>
            <p className="statnote">
              Counted from the live database when this page loaded — not a figure frozen at launch.
              There are no customer logos on this page because Shortlist is new and nobody has been
              hired through it yet.
            </p>
          </div>
        </section>
      )}

      {/* ---------------- the pipeline ---------------- */}
      <section className="rule-sec" id="how">
        <div className="wrap2">
          <div className="eyebrow-sm">The pipeline.</div>
          <h2 className="bighead">Four stages. One agent. Zero spreadsheets.</h2>
          <Pipeline boards={stats?.boards ?? 1392} jobs={stats?.jobs ?? 64000} />
        </div>
      </section>

      {/* ---------------- scoring ---------------- */}
      <section className="rule-sec" id="scoring">
        <div className="wrap2">
          <div className="eyebrow-sm">Why it reads first.</div>
          <h2 className="bighead">Most tools spray. This one checks four things before it moves.</h2>
          <div className="feats">
            <div className="feat reveal"><div className="fi">◎</div><h3>Reads the real requirements</h3>
              <p>Separates hard requirements from nice-to-haves, so a tool named in the benefits section never counts as a must.</p></div>
            <div className="feat reveal"><div className="fi">◆</div><h3>Keywords in their words</h3>
              <p>ATS filters match literally. If the posting says &ldquo;CI/CD&rdquo;, your résumé says CI/CD — not &ldquo;continuous integration&rdquo;.</p></div>
            <div className="feat reveal"><div className="fi">✛</div><h3>Never invents experience</h3>
              <p>Every rewrite is re-checked against your original. A skill that wasn&apos;t there is rejected before it can be sent.</p></div>
            <div className="feat reveal"><div className="fi">⬒</div><h3>Stops when it should</h3>
              <p>Missing a hard requirement, or the form asks something only you can answer? It holds the application for you.</p></div>
          </div>
        </div>
      </section>

      {/* ---------------- limits ---------------- */}
      <section className="rule-sec" id="limits">
        <div className="wrap2">
          <div className="eyebrow-sm">Plainly.</div>
          <h2 className="bighead">What it won&apos;t do.</h2>
          <p className="lede">Worth knowing before you trust it with your name.</p>
          <div className="nots">
            <div className="not reveal"><b>Invent skills.</b><span>A tailored résumé is checked against your original. If a skill appears that you never claimed, the rewrite is discarded rather than sent.</span></div>
            <div className="not reveal"><b>Defeat bot checks.</b><span>When a form asks for human verification, it stops and hands the application to you. It does not try to get around it.</span></div>
            <div className="not reveal"><b>Apply twice.</b><span>One application per job per person, enforced by a database constraint — not by hoping the retry logic behaves.</span></div>
            <div className="not reveal"><b>Answer for you.</b><span>Veteran, gender, race and disability questions are left blank. Employers must ask them; nothing requires an agent to answer them.</span></div>
            <div className="not reveal"><b>Promise interviews.</b><span>It gets a well-matched, well-formatted application in front of a human. What happens next is the employer&apos;s call.</span></div>
            <div className="not reveal"><b>Submit, today.</b><span>The apply worker is still being written. Everything up to the submit button works; the submit button is yours for now.</span></div>
          </div>
        </div>
      </section>

      {/* ---------------- pricing ---------------- */}
      <section className="rule-sec" id="pricing">
        <div className="wrap2"><Pricing /></div>
      </section>

      {/* ---------------- faq ---------------- */}
      <section className="rule-sec" id="faq">
        <div className="wrap2">
          <div className="faq2">
            <div className="faq2-side">
              <div className="eyebrow-sm">Frequently asked.</div>
              <h2 className="bighead">What people ask before signing up.</h2>
              <p className="lede">
                Something else on your mind? The code is open at{' '}
                <a href="https://github.com/umarfaaruk7675/shortlist" target="_blank" rel="noopener noreferrer">
                  github.com/umarfaaruk7675/shortlist
                </a>{' '}
                — including the parts that are not finished.
              </p>
            </div>
            <div className="faq2-list">
              {FAQ.map(([q, a]) => (
                <details className="reveal" key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- closing ---------------- */}
      <section className="closer">
        <div className="wrap2">
          <div className="eyebrow-sm">Free to start. No card.</div>
          <h2 className="hugehead">Your next role is already posted.</h2>
          <Link className="btn-dark big" href="/login">Get started</Link>
        </div>
      </section>

      <footer className="sitefoot2">
        <div className="wrap2">
          <div className="foot2-grid">
            <div className="foot2-brand">
              <Link className="brandlink" href="/"><Logo size={21} /><span className="brand-word">Shortlist</span></Link>
              <p>
                An honest agent for job applications. It reads the posting, scores it against what
                you have actually done, and tells you when it cannot help.
              </p>
            </div>
            <div className="foot2-col">
              <h4>Product</h4>
              <a href="#how">How it works</a>
              <a href="#scoring">Scoring</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">FAQ</a>
            </div>
            <div className="foot2-col">
              <h4>Honest</h4>
              <a href="#limits">What it won&apos;t do</a>
              <a href="#faq">Not built yet</a>
              <a href="https://github.com/umarfaaruk7675/shortlist" target="_blank" rel="noopener noreferrer">Read the source</a>
            </div>
            <div className="foot2-col">
              <h4>Account</h4>
              <Link href="/login">Log in</Link>
              <Link href="/login">Create an account</Link>
            </div>
          </div>
          <p className="foot2-note">
            Shortlist reads public job-board APIs published by employers. It is not affiliated with
            Greenhouse, Lever or Ashby, and it does not promise interviews, offers or sponsorship.
          </p>
        </div>
      </footer>
    </>
  );
}
