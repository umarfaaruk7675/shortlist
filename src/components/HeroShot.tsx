'use client';

import { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';
import { BadgeCheck, Sparkles } from 'lucide-react';
import { EASE } from '@/components/motion';

const ROWS = [
  { lg: 'LN', bg: '#5e6ad2', role: 'Senior QA Automation Engineer', where: 'Linear · Remote', score: 91, kws: ['playwright', 'ci/cd'] },
  { lg: 'ST', bg: '#635bff', role: 'SDET, Platform', where: 'Stripe · Bengaluru', score: 86, kws: ['python', 'api testing'] },
  { lg: 'FG', bg: '#0d0d0d', role: 'Test Automation Lead', where: 'Figma · Remote', score: 73, kws: ['selenium'] },
  { lg: 'RZ', bg: '#2b6ff0', role: 'Software Engineer in Test', where: 'Razorpay · Bengaluru', score: 68, kws: ['java'] },
];

/**
 * The product preview under the hero. It starts tipped back and rises upright
 * as it scrolls into place, spring-smoothed so it never jitters with the wheel.
 * The rows are an illustration and say so.
 */
export function HeroShot() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 25%'] });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4 });
  const rotateX = useTransform(p, [0, 1], [24, 0]);
  const scale = useTransform(p, [0, 1], [0.92, 1]);
  const y = useTransform(p, [0, 1], [40, 0]);

  return (
    <div className="stage" ref={ref}>
      <motion.div
        className="float-card float-a"
        initial={{ opacity: 0, x: -20 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }}
        transition={{ delay: 0.5, duration: 0.7, ease: EASE }}
      >
        <BadgeCheck /> 0 skills invented
      </motion.div>
      <motion.div
        className="float-card float-b"
        initial={{ opacity: 0, x: 20 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }}
        transition={{ delay: 0.7, duration: 0.7, ease: EASE }}
      >
        <Sparkles /> 12 new matches today
      </motion.div>

      <motion.div className="shot" style={{ rotateX, scale, y }}>
        <div className="shot-bar" aria-hidden="true">
          <i /><i /><i /><span>shortlizai.com/dashboard</span>
        </div>
        <div className="shot-body">
          <aside className="shot-side" aria-hidden="true">
            <b>Pipeline</b>
            <span className="sel">Matches <em>34</em></span>
            <span>Saved <em>8</em></span>
            <span>Needs you <em>2</em></span>
            <b>You</b>
            <span>Resume</span>
            <span>Filters</span>
          </aside>
          <div className="shot-main">
            <div className="shot-head">
              <b>Top matches</b>
              <span>Example data</span>
            </div>
            {ROWS.map((r, i) => (
              <motion.div
                className="shot-row"
                key={r.lg}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.25 + i * 0.09, duration: 0.5, ease: EASE }}
              >
                <span className="shot-logo" style={{ background: r.bg }}>{r.lg}</span>
                <span className="shot-role"><b>{r.role}</b><span>{r.where}</span></span>
                <span className="shot-kws">{r.kws.map((k) => <span className="kw kw-y" key={k}>{k}</span>)}</span>
                <span className={`ring${r.score >= 80 ? '' : ' lo'}`} style={{ '--p': r.score } as React.CSSProperties}><b>{r.score}</b></span>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
