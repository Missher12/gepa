import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { tokenizeDigitScroll } from '../utils/digitScroll';
import { cn } from '../utils/cn';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

interface DigitScrollProps {
  value: number | string;
  className?: string;
  delay?: number;
}

export default function DigitScroll({ value, className, delay = 0 }: DigitScrollProps) {
  const prefersReducedMotion = useReducedMotion();
  const [entered, setEntered] = useState(Boolean(prefersReducedMotion));

  useEffect(() => {
    if (prefersReducedMotion) {
      setEntered(true);
      return;
    }
    const raf = requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [prefersReducedMotion]);

  const tokens = useMemo(() => tokenizeDigitScroll(value), [value]);

  return (
    <span
      className={cn('inline-flex items-center stat-number leading-none', className)}
      aria-label={String(value)}
    >
      {tokens.map((token, idx) => {
        if (token.kind === 'static') {
          return (
            <span key={token.key} aria-hidden="true" className="inline-flex h-[1.2em] items-center leading-none">
              {token.value}
            </span>
          );
        }

        const targetDigit = entered ? token.value : 0;

        return (
          <span
            key={token.key}
            aria-hidden="true"
            className="inline-block h-[1.2em] overflow-hidden align-middle relative"
          >
            <motion.span
              initial={prefersReducedMotion ? false : { y: '0%' }}
              animate={{ y: `${-targetDigit * 10}%` }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      stiffness: 320,
                      damping: 30,
                      mass: 0.72,
                      delay: delay + idx * 0.025,
                    }
              }
              className="flex flex-col will-change-transform"
            >
              {DIGITS.map((d) => (
                <span key={d} className="h-[1.2em] shrink-0 leading-none flex items-center justify-center">
                  {d}
                </span>
              ))}
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}
