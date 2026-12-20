'use client';

import { useEffect, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';

const INTERACTIVE = 'a, button, [role="button"], summary, label, select, .act, .tab-pill, .fpill, .tabchip';
const TEXT_ENTRY = 'input, textarea, [contenteditable="true"]';

/**
 * A soft follower for the mouse: a dot that tracks closely and a ring that
 * trails on a spring. The ring opens up over anything clickable and squeezes
 * on press. The real cursor stays visible, so nothing about pointing changes.
 * Only on devices with a fine pointer (mouse or trackpad) and never when the
 * user asks for reduced motion.
 */
export function Cursor() {
  const reduce = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const [typing, setTyping] = useState(false);
  const [down, setDown] = useState(false);

  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const dotX = useSpring(x, { stiffness: 1200, damping: 60, mass: 0.3 });
  const dotY = useSpring(y, { stiffness: 1200, damping: 60, mass: 0.3 });
  const ringX = useSpring(x, { stiffness: 260, damping: 26, mass: 0.6 });
  const ringY = useSpring(y, { stiffness: 260, damping: 26, mass: 0.6 });

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine) and (hover: hover)');
    const update = () => setEnabled(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!enabled || reduce) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      x.set(e.clientX);
      y.set(e.clientY);
      setVisible(true);
      const el = e.target instanceof Element ? e.target : null;
      setTyping(!!el?.closest(TEXT_ENTRY));
      setHover(!!el?.closest(INTERACTIVE));
    };
    const leave = () => setVisible(false);
    const press = () => setDown(true);
    const release = () => setDown(false);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', press, { passive: true });
    window.addEventListener('pointerup', release, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [enabled, reduce, x, y]);

  if (!enabled || reduce) return null;

  // Over text fields the follower fades so it never sits on what is typed.
  const shown = visible && !typing;
  const ringSize = hover ? 46 : 30;

  return (
    <div className="cursor-layer" aria-hidden="true">
      <motion.span
        className="cursor-ring"
        style={{ x: ringX, y: ringY }}
        animate={{
          width: ringSize,
          height: ringSize,
          opacity: shown ? 1 : 0,
          scale: down ? 0.82 : 1,
          backgroundColor: hover ? 'rgba(110, 61, 235, 0.10)' : 'rgba(110, 61, 235, 0)',
          borderColor: hover ? 'rgba(110, 61, 235, 0.55)' : 'rgba(110, 61, 235, 0.35)',
        }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      />
      <motion.span
        className="cursor-dot"
        style={{ x: dotX, y: dotY }}
        animate={{ opacity: shown && !hover ? 1 : 0, scale: down ? 0.6 : 1 }}
        transition={{ duration: 0.18 }}
      />
    </div>
  );
}
