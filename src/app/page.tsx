import Link from 'next/link';
import { Motion } from '@/components/Motion';
import { HeroUpload } from '@/components/HeroUpload';
import { getPublicStats } from '@/lib/stats';

// Rendered per request, not prerendered at build. The stats band is meant to
// show the catalogue as it is right now; baked at build time it froze at
// whatever the numbers were when the deploy ran — and when the build-time
// fetch failed, it silently shipped a page with no stats at all and no
// runtime log to explain it.
export const dynamic = 'force-dynamic';

export default async function Landing() {
  const stats = await getPublicStats();
  const n = (v: number) => v.toLocaleString('en-US');

  return (
    <>
      <Motion />
      <div className="wrap">
        <header className="nav">
          <div className="brand"><span className="mark">S</span> Shortlist</div>
          <nav>
            <a href="#how">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">Questions</a>
          </nav>
          <Link className="btn b-ink" href="/login">Start free</Link>
        </header>
      </div>

      <div className="hero">
        <div className="wrap">
          <span className="eyebrow"><span className="dot" /> Reads the job description, not just the title</span>
          <h1>Apply to the jobs that <em>actually</em> fit</h1>
          <p className="sub">
            Shortlist watches company career pages, scores every new role against your real
            experience, rewrites your résumé so an ATS can read it — and applies while you sleep.
          </p>
          <div className="cta">
            <Link className="btn b-acc" href="/login">Start free — 25 applications</Link>
            <a className="btn b-out" href="#how">See how it scores</a>
          </div>
          <p className="micro">No card required · Your résumé is never invented on</p>

          <div className="herodrop">
            <div className="herodrop-or"><span>or see what it makes of your résumé first</span></div>
            <HeroUpload />
          </div>
        </div>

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
      </div>

      {stats && (
        <div className="statband">
          <div className="wrap">
            <div className="statrow">
              <div className="statcell reveal"><b>{n(stats.jobs)}</b><span>open roles, live right now</span></div>
              <div className="statcell reveal"><b>{n(stats.boards)}</b><span>company career pages watched</span></div>
              <div className="statcell reveal"><b>{n(stats.freshThisWeek)}</b><span>posted in the last 7 days</span></div>
              <div className="statcell reveal"><b>{n(stats.remote)}</b><span>open to remote</span></div>
            </div>
            <p className="statnote">Counted from the live database when this page loaded, not a figure frozen at launch.</p>
          </div>
        </div>
      )}

      <div className="band">
        <div className="wrap">
          <h2 className="reveal">Most tools spray applications. This one reads first.</h2>
          <p className="lede">Four things decide whether an application is worth sending. Shortlist checks all four before it moves.</p>
          <div className="feats">
            <div className="feat reveal"><div className="fi">◎</div><h3>Reads the real requirements</h3>
              <p>Separates hard requirements from nice-to-haves, so a tool named in the benefits section never counts as a must.</p></div>
            <div className="feat reveal"><div className="fi">◆</div><h3>Keywords in their words</h3>
              <p>ATS filters match literally. If the posting says “CI/CD”, your résumé says CI/CD — not “continuous integration”.</p></div>
            <div className="feat reveal"><div className="fi">✛</div><h3>Never invents experience</h3>
              <p>Every rewrite is re-checked against your original résumé. A skill that wasn’t there is rejected before it can be sent.</p></div>
            <div className="feat reveal"><div className="fi">⬒</div><h3>Stops when it should</h3>
              <p>Missing a hard requirement, or the form asks something only you can answer? It holds the application for you.</p></div>
          </div>
        </div>
      </div>

      <div className="band alt" id="how">
        <div className="wrap">
          <h2 className="reveal">From posting to submitted</h2>
          <p className="lede">Runs on a schedule. You see every step, and you can stop any of them.</p>
          <div className="steps">
            <div className="step live reveal"><div className="n">01</div><h3>Watch</h3><p>Pulls new roles straight from company career pages through each ATS&apos;s own public job-board API.</p></div>
            <div className="step live reveal"><div className="n">02</div><h3>Score</h3><p>Weighs each posting against your résumé and shows the reasoning — covered keywords and real gaps — not just a number.</p></div>
            <div className="step live reveal"><div className="n">03</div><h3>Tailor</h3><p>Rewrites bullets to surface what you&apos;ve genuinely done, in ATS-safe formatting.</p></div>
            <div className="step live reveal"><div className="n">04</div><h3>Apply</h3><p>Fills the employer&apos;s form and submits. Anything it can&apos;t answer honestly comes back to you.</p></div>
          </div>
        </div>
      </div>

      <div className="band" id="honest">
        <div className="wrap">
          <h2 className="reveal">What it won&apos;t do</h2>
          <p className="lede">Worth knowing before you trust it with your name.</p>
          <div className="feats">
            <div className="feat reveal"><div className="fi">✕</div><h3>Invent skills</h3>
              <p>A tailored résumé is checked against your original. If a skill appears that you never claimed, the rewrite is discarded rather than sent.</p></div>
            <div className="feat reveal"><div className="fi">✕</div><h3>Defeat bot checks</h3>
              <p>When an employer&apos;s form asks for human verification, Shortlist stops and hands it to you. It does not try to get around it.</p></div>
            <div className="feat reveal"><div className="fi">✕</div><h3>Apply twice</h3>
              <p>One application per job per person, enforced by a database constraint — not by hoping the retry logic behaves.</p></div>
            <div className="feat reveal"><div className="fi">✕</div><h3>Promise interviews</h3>
              <p>It gets a well-matched, well-formatted application in front of a human. What happens next is the employer&apos;s call.</p></div>
          </div>
        </div>
      </div>

      <div className="band alt" id="pricing">
        <div className="wrap">
          <h2>Pricing</h2>
          <p className="lede">Start free. The limit is applications sent, not jobs you can see.</p>
          <div className="tiers">
            <div className="tier reveal">
              <h3>Free</h3>
              <p className="price">₹0<span>/month</span></p>
              <ul>
                <li>25 applications a month</li>
                <li>Every job, every board</li>
                <li>Match scoring and gap detection</li>
                <li>Résumé tailoring</li>
              </ul>
              <Link className="btn b-out wide" href="/login">Start free</Link>
            </div>
            <div className="tier featured reveal">
              <span className="badge">Most useful</span>
              <h3>Pro</h3>
              <p className="price">₹499<span>/month</span></p>
              <ul>
                <li>600 applications a month</li>
                <li>Everything in Free</li>
                <li>Priority scoring runs</li>
                <li>Application history and replies</li>
              </ul>
              <Link className="btn b-acc wide" href="/login">Start free, upgrade later</Link>
            </div>
            <div className="tier reveal">
              <h3>Power</h3>
              <p className="price">₹1,299<span>/month</span></p>
              <ul>
                <li>1,500 applications a month</li>
                <li>Everything in Pro</li>
                <li>Multiple résumé profiles</li>
                <li>Earliest access to new boards</li>
              </ul>
              <Link className="btn b-out wide" href="/login">Start free, upgrade later</Link>
            </div>
          </div>
          <p className="statnote">No card to start. Billing is not live yet — every account is on Free today.</p>
        </div>
      </div>

      <div className="band" id="faq">
        <div className="wrap">
          <h2>Questions</h2>
          <div className="faq">
            <details className="reveal">
              <summary>Where do the jobs come from?</summary>
              <p>Straight from employers&apos; own career pages, through the public job-board APIs that Greenhouse, Lever and Ashby publish so those pages can render. Nothing is scraped and no job board sits in between, which is why every apply link goes to the employer rather than an aggregator.</p>
            </details>
            <details className="reveal">
              <summary>Will it lie on my résumé to get me more interviews?</summary>
              <p>No, and that is enforced in code rather than promised. After a résumé is tailored it is re-read and compared against your original. If any skill appears that you never claimed, the rewrite is thrown away and your résumé is sent as written. A résumé claiming Kubernetes fails the first screening call anyway.</p>
            </details>
            <details className="reveal">
              <summary>What does the match score actually mean?</summary>
              <p>It weighs hard requirements you can evidence (55%), nice-to-haves (15%), how well the job title matches your background (20%), and years of experience against the stated bar (10%). No model is involved, so the same job and résumé always give the same score, and you can see which keywords were covered and which were missing.</p>
            </details>
            <details className="reveal">
              <summary>Can it apply to anything automatically?</summary>
              <p>Not yet. Discovery, scoring and tailoring work today; the part that fills in an employer&apos;s form and presses submit is still being built. Until it ships, Shortlist finds and ranks the jobs and you click apply.</p>
            </details>
            <details className="reveal">
              <summary>What happens when a form asks something odd?</summary>
              <p>It stops. An unmet hard requirement, a question with no honest answer in your résumé, or a human-verification step all hold the application for you to decide. It will not guess on your behalf and it will not try to defeat a bot check.</p>
            </details>
            <details className="reveal">
              <summary>Is my résumé used to train anything?</summary>
              <p>No. It is stored against your account, readable only by you — enforced by row-level security in the database, not by application code. It is sent to a language model only to tailor it for a specific job, and only if you leave tailoring on.</p>
            </details>
          </div>
        </div>
      </div>

      <div className="foot">
        <div className="wrap">
          <h2>Your next role is already posted</h2>
          <p>Start with 25 free applications. No card.</p>
          <Link className="btn b-acc" href="/login">Start free</Link>
        </div>
      </div>

      <footer className="sitefoot">
        <div className="wrap">
          <div className="footrow">
            <div className="brand"><span className="mark">S</span> Shortlist</div>
            <nav>
              <a href="#how">How it works</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">Questions</a>
              <a href="#honest">What it won&apos;t do</a>
            </nav>
          </div>
          <p className="footnote">
            Shortlist reads public job-board APIs published by employers. It is not affiliated with
            Greenhouse, Lever or Ashby. It does not promise interviews, offers or sponsorship.
          </p>
        </div>
      </footer>
    </>
  );
}
