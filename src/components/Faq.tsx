'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { EASE, Stagger, StaggerItem } from '@/components/motion';

export function Faq({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <Stagger className="faq-list">
      {items.map(([q, a], i) => {
        const on = open === i;
        return (
          <StaggerItem key={q} className={`faq-item${on ? ' open' : ''}`}>
            <button className="faq-q" aria-expanded={on} onClick={() => setOpen(on ? null : i)}>
              {q}
              <motion.span animate={{ rotate: on ? 45 : 0 }} transition={{ duration: 0.3, ease: EASE }}>
                <Plus />
              </motion.span>
            </button>
            <AnimatePresence initial={false}>
              {on && (
                <motion.div
                  key="a"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.35, ease: EASE }}
                  style={{ overflow: 'hidden' }}
                >
                  <p className="faq-a">{a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}
