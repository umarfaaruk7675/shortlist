'use client';

import { useState } from 'react';

const STAGES = [
  { id: 'find', n: '01', label: 'Find' },
  { id: 'score', n: '02', label: 'Score' },
  { id: 'tailor', n: '03', label: 'Tailor' },
  { id: 'track', n: '04', label: 'Track' },
];

export function Pipeline({ boards, jobs }: { boards: number; jobs: number }) {
  const [on, setOn] = useState('find');
  const i = STAGES.findIndex((s) => s.id === on);
  const n = (v: number) => v.toLocaleString('en-US');

  return (
    <div className="pipe-block">
      <div className="pipe-steps" role="tablist" aria-label="How it works">
        {STAGES.map((s, k) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={on === s.id}
            className={`pipe-step${on === s.id ? ' on' : ''}${k < i ? ' done' : ''}`}
            onClick={() => setOn(s.id)}
          >
            <em>{s.n}</em> {s.label}
          </button>
        ))}
      </div>

      {on === 'find' && (
        <>
          <p className="pipe-lede">
            Shortlist reads {n(boards)} company career pages every day through the public job-board
            APIs those pages are built on. No job board sits in between, so every link you get goes
            to the employer.
          </p>
          <div className="bento">
            <div className="bx bx-dark">
              <div className="bx-tag">01 · find → head start</div>
              <h3>{n(boards)} career pages, read every day.</h3>
              <div className="term">
                <span><i>10:19:48</i> greenhouse.io/zeta <b>4 new</b></span>
                <span><i>10:19:48</i> lever.co/postman <b>0 new</b></span>
                <span><i>10:19:49</i> ashbyhq.com/ramp <b>2 new</b></span>
                <span><i>10:19:51</i> greenhouse.io/figma <b className="z">1 new</b></span>
              </div>
              <div className="bx-foot"><span>via each ATS&apos;s own API</span><span>{n(jobs)} live</span></div>
            </div>
            <div className="bx">
              <div className="bx-tag">02 · source</div>
              <h4>Straight from the employer.</h4>
              <p>
                Aggregators relist jobs that closed weeks ago and send you to their own form.
                Reading the employer&apos;s board instead means the role is open and the apply link
                is the real one.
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

      {on === 'score' && (
        <>
          <p className="pipe-lede">
            Every role is compared against your résumé by a fixed formula — no model, no
            randomness. The same job and the same résumé always give the same number, and you can
            see exactly where it came from.
          </p>
          <div className="bento">
            <div className="bx bx-dark">
              <div className="bx-tag">01 · score → shown in full</div>
              <h3>Why it scored 84.</h3>
              <div className="wts">
                <div><span>Hard requirements you can evidence</span><b>55%</b><i style={{ width: '88%' }} /></div>
                <div><span>Nice-to-haves</span><b>15%</b><i style={{ width: '60%' }} /></div>
                <div><span>Title alignment</span><b>20%</b><i style={{ width: '92%' }} /></div>
                <div><span>Years against the stated bar</span><b>10%</b><i style={{ width: '70%' }} /></div>
              </div>
              <div className="bx-foot"><span>deterministic</span><span>no LLM in the loop</span></div>
            </div>
            <div className="bx">
              <div className="bx-tag">02 · evidence</div>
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
              <div className="bx-tag">03 · reading</div>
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

      {on === 'tailor' && (
        <>
          <p className="pipe-lede">
            Tailoring resurfaces what you have already done in the posting&apos;s own words. It
            cannot add anything, and that is enforced by a check rather than a promise.
          </p>
          <div className="bento">
            <div className="bx bx-dark">
              <div className="bx-tag">01 · tailor → reworded, never invented</div>
              <h3>Same facts. Their vocabulary.</h3>
              <div className="diff">
                <div className="diff-row"><em>before</em><p>Built automated checks for the booking flow.</p></div>
                <div className="diff-row ok"><em>after</em><p>Built Selenium regression suites for the booking flow, run in CI/CD on every merge.</p></div>
              </div>
              <div className="bx-foot"><span>selenium and ci/cd were already on your résumé</span></div>
            </div>
            <div className="bx">
              <div className="bx-tag">02 · the check</div>
              <h4>Rewrites are re-read.</h4>
              <p>
                After a rewrite, the new text is inventoried and compared with the original. Any
                skill that appears from nowhere means the whole rewrite is discarded and your
                résumé goes out as you wrote it.
              </p>
            </div>
            <div className="bx">
              <div className="bx-tag">03 · formatting</div>
              <h4>Readable by the filter.</h4>
              <p>
                No tables, no columns, no text in images, no symbols a parser chokes on. The
                prettiest résumé in the pile loses to the one the software can actually read.
              </p>
            </div>
          </div>
        </>
      )}

      {on === 'track' && (
        <>
          <p className="pipe-lede">
            Everything scored, saved, queued and sent lives in one table. Submitting is the one
            stage that is not built yet — the apply worker is still being written, so today the
            last click is yours.
          </p>
          <div className="bento">
            <div className="bx bx-dark">
              <div className="bx-tag">01 · track → one table</div>
              <h3>Where every application stands.</h3>
              <div className="mini-tbl">
                <div><b>Zeta</b><span>QA Automation Engineer</span><em className="g">submitted</em></div>
                <div><b>Postman</b><span>SDET II</span><em className="v">queued</em></div>
                <div><b>Razorpay</b><span>Software Engineer in Test</span><em className="a">needs you</em></div>
              </div>
              <div className="bx-foot"><span>saved, passed and sent, all in one place</span></div>
            </div>
            <div className="bx">
              <div className="bx-tag">02 · held</div>
              <h4>It stops, and says why.</h4>
              <p>
                An unmet hard requirement, a question with no honest answer, or a human
                verification step holds the application and tells you which of the three it was.
              </p>
            </div>
            <div className="bx">
              <div className="bx-tag">03 · never twice</div>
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
  );
}
