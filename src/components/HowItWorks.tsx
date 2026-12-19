'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView } from 'motion/react';
import { EASE } from '@/components/motion';

const STEPS = [
  { id: 'find', n: '01', label: 'Find' },
  { id: 'score', n: '02', label: 'Score' },
  { id: 'tailor', n: '03', label: 'Tailor' },
  { id: 'track', n: '04', label: 'Track' },
];

const DWELL = 7000;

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
  { label: 'Hard requirements you can evidence', w: '55%', fill: 88 },
  { label: 'Title alignment', w: '20%', fill: 92 },
  { label: 'Nice-to-haves', w: '15%', fill: 60 },
  { label: 'Years against the stated bar', w: '10%', fill: 70 },
];

const TRACK = [
  { co: 'Zeta', role: 'QA Automation Engineer', st: 'submitted', cls: 'g' },
  { co: 'Postman', role: 'SDET II', st: 'queued', cls: 'v' },
  { co: 'Razorpay', role: 'Software Engineer in Test', st: 'needs you', cls: 'a' },
  { co: 'Freshworks', role: 'Automation Test Engineer', st: 'saved', cls: 'n' },
];

const list = { hidden: {}, show: { transition: { staggerChildren: 0.12, delayChildren: 0.15 } } };
const row = { hidden: { opacity: 0, x: -8 }, show: { opacity: 1, x: 0, transition: { duration: 0.4, ease: EASE } } };

/**
 * Four tabs that advance on their own while the section is on screen, with a
 * progress bar under the active one. Clicking a tab takes over and stops the
 * auto-advance, so nobody has a panel pulled away mid-read.
 */
export function HowItWorks({ boards, jobs }: { boards: number; jobs: number }) {
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { margin: '-20% 0px -20% 0px' });
  const n = (v: number) => v.toLocaleString('en-US');

  useEffect(() => {
    if (!auto || !visible) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), DWELL);
    return () => clearTimeout(t);
  }, [step, auto, visible]);

  const found = SCAN.reduce((s, r) => s + r[2], 0);

  return (
    <div ref={ref}>
      <div className="how-tabs" role="tablist" aria-label="How it works">
        {STEPS.map((s, k) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={step === k}
            className={`how-tab${step === k ? ' on' : ''}`}
            onClick={() => { setAuto(false); setStep(k); }}
          >
            <em>{s.n}</em>
            <b>{s.label}</b>
            {step === k && (
              <motion.span
                key={`${k}-${auto && visible}`}
                className="how-bar"
                initial={{ width: auto && visible ? '0%' : '100%' }}
                animate={{ width: '100%' }}
                transition={{ duration: auto && visible ? DWELL / 1000 : 0, ease: 'linear' }}
              />
            )}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          className="how-pane"
          role="tabpanel"
          initial={{ opacity: 0, y: 16, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -10, filter: 'blur(4px)' }}
          transition={{ duration: 0.45, ease: EASE }}
        >
          {step === 0 && (
            <>
              <div className="panel panel-dark">
                <div className="tagline">find · straight from the employer</div>
                <h3>{n(boards)} career pages, read every day.</h3>
                <motion.div className="term" aria-hidden="true" variants={list} initial="hidden" animate="show">
                  {SCAN.map(([t, host, got]) => (
                    <motion.span className="term-row" key={host} variants={row}>
                      <i>{t}</i><span>{host}</span><b className={got ? 'z' : ''}>{got} new</b>
                    </motion.span>
                  ))}
                </motion.div>
                <div className="panel-foot">
                  <span>via each ATS&apos;s public API</span>
                  <span><b>{found}</b> found this pass · {n(jobs)} live</span>
                </div>
              </div>
              <div className="how-side">
                <div className="panel">
                  <h4>No aggregator in between.</h4>
                  <p>Job boards relist roles that closed weeks ago. Reading the employer&apos;s own board means the role is open and the apply link is the real one.</p>
                </div>
                <div className="panel">
                  <h4>Newest first.</h4>
                  <p>Being early is most of the advantage. Your feed is ordered by posting date and filtered to the last seven days unless you widen it.</p>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="panel panel-dark">
                <div className="tagline">score · shown in full</div>
                <h3>Why this role scored 84.</h3>
                <div className="weights">
                  {WEIGHTS.map((w, k) => (
                    <div key={w.label}>
                      <div className="weight-top"><span>{w.label}</span><b>{w.w}</b></div>
                      <div className="weight-bar">
                        <motion.i
                          initial={{ width: 0 }}
                          animate={{ width: `${w.fill}%` }}
                          transition={{ duration: 1, ease: EASE, delay: 0.2 + k * 0.12 }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="panel-foot"><span>deterministic formula</span><span>no LLM in the loop</span></div>
              </div>
              <div className="how-side">
                <div className="panel">
                  <h4>See which words were covered.</h4>
                  <div className="chips" style={{ margin: '4px 0 12px' }}>
                    <span className="kw kw-y">selenium</span><span className="kw kw-y">python</span>
                    <span className="kw kw-y">ci/cd</span><span className="kw kw-n">kubernetes</span>
                  </div>
                  <p>Green is evidenced in your resume, red is missing. A gap is shown, not averaged away.</p>
                </div>
                <div className="panel">
                  <h4>Musts, not benefits.</h4>
                  <p>A tool named in the perks list is not a requirement. &ldquo;Ideally&rdquo; never gets counted as &ldquo;must&rdquo;.</p>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="panel panel-dark">
                <div className="tagline">tailor · reworded, never invented</div>
                <h3>Same facts. Their vocabulary.</h3>
                <div className="diff">
                  <div className="diff-row">
                    <em>before</em>
                    <p>Built automated checks for the booking flow.</p>
                  </div>
                  <motion.div
                    className="diff-row after"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.6, duration: 0.5, ease: EASE }}
                  >
                    <em>after</em>
                    <p>Built <mark>Selenium</mark> regression suites for the booking flow, run in <mark>CI/CD</mark> on every merge.</p>
                  </motion.div>
                </div>
                <motion.div className="verify" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1, duration: 0.4 }}>
                  <span>42 skills before · 42 after · <b>0 invented</b></span>
                  <span className="ok">accepted</span>
                </motion.div>
                <div className="panel-foot"><span>both highlighted words were already on the resume</span></div>
              </div>
              <div className="how-side">
                <div className="panel">
                  <h4>Every rewrite is re-read.</h4>
                  <p>The new text is checked against your original. If a skill appears from nowhere, the rewrite is thrown away and your resume goes out as you wrote it.</p>
                </div>
                <div className="panel">
                  <h4>Readable by the filter.</h4>
                  <p>No tables, no columns, no text inside images. The prettiest resume loses to the one the software can read.</p>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="panel panel-dark">
                <div className="tagline">track · one table</div>
                <h3>Where every application stands.</h3>
                <motion.div className="track" variants={list} initial="hidden" animate="show">
                  {TRACK.map((r) => (
                    <motion.div key={r.co} className="track-row" variants={row}>
                      <b>{r.co}</b><span>{r.role}</span><em className={r.cls}>{r.st}</em>
                    </motion.div>
                  ))}
                </motion.div>
                <div className="panel-foot"><span>saved, passed and sent, in one place</span></div>
              </div>
              <div className="how-side">
                <div className="panel">
                  <h4>It stops, and says why.</h4>
                  <p>An unmet hard requirement, a question with no honest answer, or a human check holds the application and tells you which it was.</p>
                </div>
                <div className="panel">
                  <h4>Never the same job twice.</h4>
                  <p>One application per job is a database constraint, so a retry can never send a duplicate.</p>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
