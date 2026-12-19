'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

const STAGES = [
  { id: 'find', n: '01', label: 'Find' },
  { id: 'score', n: '02', label: 'Score' },
  { id: 'tailor', n: '03', label: 'Tailor' },
  { id: 'track', n: '04', label: 'Track' },
];

const SCAN = [
  ['10:19:48', 'greenhouse.io/zeta', 4],
  ['10:19:48', 'lever.co/postman', 0],
  ['10:19:49', 'ashbyhq.com/ramp', 2],
  ['10:19:50', 'greenhouse.io/figma', 1],
  ['10:19:51', 'ashbyhq.com/linear', 3],
  ['10:19:52', 'lever.co/razorpay', 0],
  ['10:19:53', 'greenhouse.io/zepto', 6],
] as const;

const WEIGHTS = [
  { label: 'Hard requirements you can evidence', w: '55%', fill: 88, tone: 'a' },
  { label: 'Nice-to-haves', w: '15%', fill: 60, tone: 'b' },
  { label: 'Title alignment', w: '20%', fill: 92, tone: 'c' },
  { label: 'Years against the stated bar', w: '10%', fill: 70, tone: 'd' },
];

const ROWS = [
  { co: 'Zeta', role: 'QA Automation Engineer', st: 'submitted', cls: 'g' },
  { co: 'Postman', role: 'SDET II', st: 'queued', cls: 'v' },
  { co: 'Razorpay', role: 'Software Engineer in Test', st: 'needs you', cls: 'a' },
  { co: 'Freshworks', role: 'Automation Test Engineer', st: 'saved', cls: 'n' },
];

/**
 * The section pins itself and scrubs through its four stages as you scroll, so
 * reading the page and advancing the story are the same gesture.
 *
 * It pins only where that is a good idea: a viewport tall and wide enough to
 * hold a stage without clipping, and no reduced-motion preference. Everywhere
 * else the same markup falls back to ordinary tabs in normal page flow, which
 * is why the stage content is never gated behind a scroll position.
 */
export function Pipeline({ boards, jobs }: { boards: number; jobs: number }) {
  const [stage, setStage] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [live, setLive] = useState(true);
  const [tick, setTick] = useState(0);
  const [progress, setProgress] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const n = (v: number) => v.toLocaleString('en-US');

  // Decide pinning once on mount and on resize. Pinning a 100vh panel inside a
  // 600px-tall window would hide half of every stage.
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const decide = () => {
      const ok = window.innerWidth >= 900 && window.innerHeight >= 680 && !reduce.matches;
      setPinned(ok);
      setLive(!reduce.matches);
    };
    decide();
    window.addEventListener('resize', decide);
    reduce.addEventListener('change', decide);
    return () => {
      window.removeEventListener('resize', decide);
      reduce.removeEventListener('change', decide);
    };
  }, []);

  // Scroll → stage. rAF-throttled so a fast wheel does not run this per event.
  useEffect(() => {
    if (!pinned) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const el = track.current;
      if (!el) return;
      const span = el.offsetHeight - window.innerHeight;
      if (span <= 0) return;
      const p = Math.min(1, Math.max(0, -el.getBoundingClientRect().top / span));
      setProgress(p);
      setStage(Math.min(STAGES.length - 1, Math.floor(p * STAGES.length)));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(read); };
    window.addEventListener('scroll', onScroll, { passive: true });
    read();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pinned]);

  // The live content inside the dark card. One timer, reset whenever the stage
  // changes so each stage plays from its own beginning.
  useEffect(() => {
    if (!live) return;
    setTick(0);
    const t = setInterval(() => setTick((v) => v + 1), 520);
    return () => clearInterval(t);
  }, [stage, live]);

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!pinned || !el) { setStage(i); return; }
    const span = el.offsetHeight - window.innerHeight;
    // offsetTop is relative to the nearest positioned ancestor, and the section
    // above is position:relative — so it is not the document offset we need.
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + span * ((i + 0.4) / STAGES.length), behavior: 'smooth' });
  }, [pinned]);

  // Reduced motion shows every stage at its finished state rather than frozen
  // at frame one.
  const steps = live ? Math.min(SCAN.length, 1 + (tick % (SCAN.length + 2))) : SCAN.length;
  const found = SCAN.slice(0, steps).reduce((s, r) => s + r[2], 0);
  const scoreNow = live ? Math.min(84, Math.round(84 * Math.min(1, (tick + 1) / 4))) : 84;
  const showAfter = live ? tick >= 2 : true;
  const rowsIn = live ? Math.min(ROWS.length, 1 + tick) : ROWS.length;

  const body = (
    <>
      <div className="pipe-steps" role="tablist" aria-label="How it works">
        {STAGES.map((s, k) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={stage === k}
            className={`pipe-step${stage === k ? ' on' : ''}${k < stage ? ' done' : ''}`}
            onClick={() => go(k)}
          >
            <em>{s.n}</em> {s.label}
          </button>
        ))}
      </div>

      <div className="pipe-pane" key={stage}>
        {stage === 0 && (
          <>
            <p className="pipe-lede">
              Shortlist reads {n(boards)} company career pages every day through the public
              job-board APIs those pages are built on. No job board sits in between, so every link
              you get goes to the employer.
            </p>
            <div className="bento">
              <div className="bx bx-dark">
                <div className="bx-tag">01 · find → head start</div>
                <h3>{n(boards)} career pages, read every day.</h3>
                <div className="term" aria-hidden="true">
                  {SCAN.slice(0, steps).map(([t, host, got], k) => (
                    <span className="term-row" key={host} style={{ animationDelay: `${k * 40}ms` }}>
                      <i>{t}</i>
                      <u>{host}</u>
                      <b className={got ? 'z' : ''}>{got} new</b>
                    </span>
                  ))}
                  <span className="term-cursor" />
                </div>
                <div className="bx-foot">
                  <span>via each ATS&apos;s own API</span>
                  <span><b className="num">{found}</b> found this pass · {n(jobs)} live</span>
                </div>
              </div>
              <div className="bx">
                <div className="bx-tag">02 · source</div>
                <h4>Straight from the employer.</h4>
                <p>
                  Aggregators relist jobs that closed weeks ago and send you to their own form.
                  Reading the employer&apos;s board means the role is open and the apply link is the
                  real one.
                </p>
              </div>
              <div className="bx">
                <div className="bx-tag">03 · freshness</div>
                <h4>Newest first, by default.</h4>
                <p>
                  Being early is most of the advantage. Your feed is ordered by posting date and
                  filtered to the last seven days unless you widen it.
                </p>
              </div>
            </div>
          </>
        )}

        {stage === 1 && (
          <>
            <p className="pipe-lede">
              Every role is compared with your résumé by a fixed formula — no model, no randomness.
              The same job and the same résumé always give the same number, and you can see where
              it came from.
            </p>
            <div className="bento">
              <div className="bx bx-dark">
                <div className="bx-tag">02 · score → shown in full</div>
                <h3>Why it scored <span className="tally">{scoreNow}</span>.</h3>
                <div className="wts">
                  {WEIGHTS.map((w, k) => (
                    <div key={w.label} className={`wt t-${w.tone}`}>
                      <span>{w.label}</span><b>{w.w}</b>
                      <i style={{ width: `${w.fill}%`, transitionDelay: `${k * 90}ms` }} />
                    </div>
                  ))}
                </div>
                <div className="bx-foot"><span>deterministic</span><span>no LLM in the loop</span></div>
              </div>
              <div className="bx">
                <div className="bx-tag">03 · evidence</div>
                <h4>Which words were covered.</h4>
                <div className="bx-kws">
                  <span className="kw kw-y">selenium</span><span className="kw kw-y">python</span>
                  <span className="kw kw-y">ci/cd</span><span className="kw kw-y">api testing</span>
                  <span className="kw kw-n">kubernetes</span><span className="kw kw-n">go</span>
                </div>
                <p>
                  Green is evidenced in your résumé, red is missing. A gap is shown rather than
                  averaged away, because a gap is the thing you can act on.
                </p>
              </div>
              <div className="bx">
                <div className="bx-tag">04 · reading</div>
                <h4>Musts, not benefits.</h4>
                <p>
                  A tool named in the perks list is not a requirement. The parser separates the
                  requirements section from everything around it, so &quot;ideally&quot; never gets
                  counted as &quot;must&quot;.
                </p>
              </div>
            </div>
          </>
        )}

        {stage === 2 && (
          <>
            <p className="pipe-lede">
              Tailoring resurfaces what you have already done, in the posting&apos;s own words. It
              cannot add anything, and that is enforced by a check rather than a promise.
            </p>
            <div className="bento">
              <div className="bx bx-dark">
                <div className="bx-tag">03 · tailor → reworded, never invented</div>
                <h3>Same facts. Their vocabulary.</h3>
                <div className="diff">
                  <div className="diff-row">
                    <em>before</em>
                    <p>Built automated checks for the booking flow.</p>
                  </div>
                  <div className={`diff-row ok${showAfter ? ' in' : ''}`}>
                    <em>after</em>
                    <p>
                      Built <mark>Selenium</mark> regression suites for the booking flow, run in{' '}
                      <mark>CI/CD</mark> on every merge.
                    </p>
                  </div>
                </div>
                <div className={`verify${showAfter ? ' in' : ''}`}>
                  <span className="vk">inventory check</span>
                  <span className="vv">42 skills before · 42 after · <b>0 invented</b></span>
                  <span className="vp">rewrite accepted</span>
                </div>
                <div className="bx-foot">
                  <span>both highlighted words were already on your résumé</span>
                </div>
              </div>
              <div className="bx">
                <div className="bx-tag">04 · the check</div>
                <h4>Rewrites are re-read.</h4>
                <p>
                  After a rewrite, the new text is inventoried and compared with the original. Any
                  skill that appears from nowhere means the whole rewrite is discarded and your
                  résumé goes out as you wrote it.
                </p>
              </div>
              <div className="bx">
                <div className="bx-tag">05 · formatting</div>
                <h4>Readable by the filter.</h4>
                <p>
                  No tables, no columns, no text inside images, no symbols a parser chokes on. The
                  prettiest résumé in the pile loses to the one the software can read.
                </p>
              </div>
            </div>
          </>
        )}

        {stage === 3 && (
          <>
            <p className="pipe-lede">
              Everything scored, saved, queued and sent lives in one table. Submitting is the one
              stage not built yet — the apply worker is still being written, so today the last
              click is yours.
            </p>
            <div className="bento">
              <div className="bx bx-dark">
                <div className="bx-tag">04 · track → one table</div>
                <h3>Where every application stands.</h3>
                <div className="mini-tbl">
                  {ROWS.slice(0, rowsIn).map((r, k) => (
                    <div key={r.co} className="mt-row" style={{ animationDelay: `${k * 60}ms` }}>
                      <b>{r.co}</b><span>{r.role}</span><em className={r.cls}>{r.st}</em>
                    </div>
                  ))}
                </div>
                <div className="counts">
                  <div><b>{Math.min(1, rowsIn)}</b><span>submitted</span></div>
                  <div><b>{Math.max(0, Math.min(1, rowsIn - 1))}</b><span>queued</span></div>
                  <div><b>{Math.max(0, Math.min(1, rowsIn - 2))}</b><span>needs you</span></div>
                  <div><b>{Math.max(0, Math.min(1, rowsIn - 3))}</b><span>saved</span></div>
                </div>
                <div className="bx-foot"><span>saved, passed and sent, all in one place</span></div>
              </div>
              <div className="bx">
                <div className="bx-tag">05 · held</div>
                <h4>It stops, and says why.</h4>
                <p>
                  An unmet hard requirement, a question with no honest answer, or a human
                  verification step holds the application and tells you which of the three it was.
                </p>
              </div>
              <div className="bx">
                <div className="bx-tag">06 · never twice</div>
                <h4>One application per job.</h4>
                <p>
                  Enforced by a unique constraint in the database, not by hoping the retry logic
                  behaves. A duplicated worker physically cannot send a second one.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );

  const head = (
    <div className="pipe-head">
      <div>
        <div className="eyebrow-sm">The pipeline.</div>
        <h2 className="bighead">Four stages. One agent. Zero spreadsheets.</h2>
      </div>
      {pinned && (
        <div className="pipe-rail" aria-hidden="true">
          <i style={{ height: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
    </div>
  );

  if (!pinned) {
    return (
      <div className="wrapwide pipe-flow">
        {head}
        <div className="pipe-block">{body}</div>
      </div>
    );
  }

  return (
    <div className="pipe-track" ref={track} style={{ height: `${STAGES.length * 92}vh` }}>
      <div className="pipe-sticky">
        <div className="wrapwide">
          {head}
          <div className="pipe-block">{body}</div>
        </div>
      </div>
    </div>
  );
}
