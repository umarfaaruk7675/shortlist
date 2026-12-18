import Link from 'next/link';
import { Motion } from '@/components/Motion';

export default function Landing() {
  return (
    <>
      <Motion />
      <div className="wrap">
        <header className="nav">
          <div className="brand"><span className="mark">S</span> Shortlist</div>
          <nav>
            <a href="#how">How it works</a>
            <a href="#honest">What it won&apos;t do</a>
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

      <div className="foot">
        <div className="wrap">
          <h2>Your next role is already posted</h2>
          <p>Start with 25 free applications. No card.</p>
          <Link className="btn b-acc" href="/login">Start free</Link>
        </div>
      </div>
    </>
  );
}
