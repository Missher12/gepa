import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import DigitScroll from './DigitScroll';
import { computeProgressMetrics, type ProgressKind } from '../utils/progressMetrics';
import { cn } from '../utils/cn';

interface LiquidProgressBarProps {
  label: string;
  current: number;
  total: number;
  kind: ProgressKind;
  compact?: boolean;
  className?: string;
}

export default function LiquidProgressBar({
  label,
  current,
  total,
  kind,
  compact = false,
  className,
}: LiquidProgressBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const metric = computeProgressMetrics(current, total, kind);

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#525B72] min-w-0">
          <span className={cn('w-1.5 h-1.5 rounded-full shrink-0 shadow-[0_0_6px_currentColor]', metric.dotClass)} />
          <span className="truncate">{label}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0 stat-number">
          <span className="text-[#4B5568] font-medium inline-flex items-baseline">
            <DigitScroll value={metric.current} />
            <span className="mx-0.5 text-[#98A0B3]">/</span>
            <DigitScroll value={metric.total} />
          </span>
          <span className={cn('font-bold min-w-[2.4em] text-right inline-flex justify-end', metric.textClass)}>
            <DigitScroll value={`${metric.percent}%`} />
          </span>
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={metric.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          'w-full rounded-full liquid-glass-track overflow-hidden p-[1px]',
          compact ? 'h-2' : 'h-2.5',
        )}
      >
        <motion.div
          initial={false}
          animate={{ width: `${metric.percent}%` }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 220, damping: 28, mass: 0.9 }
          }
          className={cn(
            'h-full rounded-full liquid-progress-fill bg-gradient-to-r',
            metric.gradientClass,
          )}
        />
      </div>
    </div>
  );
}
