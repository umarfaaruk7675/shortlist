'use client';

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';

/**
 * A soft colour glow in the page background that drifts after the mouse.
 * Nothing is drawn on top of content and the real cursor is untouched: the
 * glow sits behind everything, so it shows through transparent backgrounds
 * (the landing hero, page canvas) and never over text or cards.
 * Mouse and trackpad only; off for reduced motion.
 */
export function Cursor() {
  const reduce = useReducedMotion();
  const [enabled, setEnabled] = useState(false);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine) and (hover: hover)');
    const update = () => setEnabled(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!enabled || reduce) return;
    const el = layer.current;
    if (!el) return;
    let tx = window.innerWidth / 2, ty = window.innerHeight / 3;
    let x = tx, y = ty, raf = 0, shown = false;

    const tick = () => {
      // Ease toward the pointer so the colour trails softly instead of snapping.
      x += (tx - x) * 0.12;
      y += (ty - y) * 0.12;
      el.style.setProperty('--gx', `${x.toFixed(1)}px`);
      el.style.setProperty('--gy', `${y.toFixed(1)}px`);
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      tx = e.clientX; ty = e.clientY;
      if (!shown) { el.classList.add('on'); shown = true; }
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const leave = () => { el.classList.remove('on'); shown = false; };
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [enabled, reduce]);

  if (!enabled || reduce) return null;
  return <div ref={layer} className="cursor-glow" aria-hidden="true" />;
}
