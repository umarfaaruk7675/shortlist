'use client';

import { MotionConfig } from 'motion/react';

/**
 * Small motion kit. MotionConfig reducedMotion="user" turns every transform
 * into a plain fade for visitors who ask the OS for less motion.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export const EASE = [0.22, 1, 0.36, 1] as const;
