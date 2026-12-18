'use client';

import { useEffect } from 'react';

/**
 * Scroll motion for the landing page.
 *
 * Two effects, both driven from a single rAF-throttled scroll handler so there
 * is only ever one layout read per frame:
 *
 *   1. The hero's product shot starts tipped back in 3D and rises upright as
 *      it scrolls into place.
 *   2. Sections fade and lift in as they enter the viewport, via
 *      IntersectionObserver rather than scroll maths.
 *
 * Everything is a no-op when the visitor has asked for reduced motion, and the
 * page is fully readable with JavaScript off — these only add polish to markup
 * that already renders.
 */
export function Motion() {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const shot = document.querySelector<HTMLElement>('.shot');
    const stage = document.querySelector<HTMLElement>('.stage');

    let frame = 0;
    const applyTilt = () => {
      frame = 0;
      if (!shot || !stage) return;

      const rect = stage.getBoundingClientRect();
      // 0 when the stage top sits at the bottom of the screen, 1 once it has
      // travelled a screen-height upward. Clamped so it never overshoots.
      const raw = 1 - rect.top / window.innerHeight;
      const p = Math.min(1, Math.max(0, raw));
      // ease-out: most of the straightening happens early, which reads as the
      // card settling rather than snapping.
      const e = 1 - Math.pow(1 - p, 2.2);

      shot.style.setProperty('--shot-rx', `${(26 * (1 - e)).toFixed(2)}deg`);
      shot.style.setProperty('--shot-tz', `${(-90 * (1 - e)).toFixed(1)}px`);
      shot.style.setProperty('--shot-s', (0.94 + 0.06 * e).toFixed(3));
      shot.style.setProperty('--shot-blur', `${(16 - 8 * e).toFixed(1)}px`);
      shot.style.setProperty('--shot-shadow', (0.85 - 0.3 * e).toFixed(2));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(applyTilt);
    };

    applyTilt();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            // One-shot: re-animating on every pass is distracting when someone
            // scrolls back up.
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.12 }
    );

    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
      io.disconnect();
    };
  }, []);

  return null;
}
