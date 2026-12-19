'use client';

import { animate, motion, MotionConfig, useInView, type HTMLMotionProps, type Variants } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

/**
 * Small motion kit shared by every page. Server components can wrap markup in
 * these without becoming client components themselves.
 *
 * MotionConfig reducedMotion="user" turns every transform into a plain fade
 * for visitors who ask the OS for less motion.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export const EASE = [0.22, 1, 0.36, 1] as const;

type DivProps = HTMLMotionProps<'div'>;

/** Fades and lifts in once, when it scrolls into view. */
export function FadeIn({ delay = 0, y = 24, children, ...rest }: DivProps & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: 0.7, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Same as FadeIn, but plays on mount rather than on scroll. For above-the-fold content. */
export function Rise({ delay = 0, y = 20, children, ...rest }: DivProps & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.8, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

const group: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

/** Children wrapped in <StaggerItem> enter one after another. */
export function Stagger({ children, onMount = false, ...rest }: DivProps & { onMount?: boolean }) {
  const trigger = onMount ? { animate: 'show' } : { whileInView: 'show', viewport: { once: true, margin: '0px 0px -8% 0px' } };
  return (
    <motion.div variants={group} initial="hidden" {...trigger} {...rest}>
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, ...rest }: DivProps) {
  return (
    <motion.div variants={item} {...rest}>
      {children}
    </motion.div>
  );
}

/** Counts up from zero the first time it is seen. */
export function CountUp({ value, duration = 1.4 }: { value: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true });
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!seen) return;
    const controls = animate(0, value, {
      duration,
      ease: EASE,
      onUpdate: (v) => setShown(Math.round(v)),
    });
    return () => controls.stop();
  }, [seen, value, duration]);

  return <span ref={ref}>{shown.toLocaleString('en-US')}</span>;
}

/** Page-level fade used by the dashboard template so tab switches feel continuous. */
export function PageFade({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }}>
      {children}
    </motion.div>
  );
}
