import React, { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { computeProgressRingGeometry } from '../utils/progressRing';
import DigitScroll from './DigitScroll';
import { cn } from '../utils/cn';

interface SvgProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
  label?: string;
  delay?: number;
}

export default function SvgProgressRing({
  percent,
  size = 60,
  strokeWidth = 5.5,
  className,
  label = '活动签到完成比例',
  delay = 0.12,
}: SvgProgressRingProps) {
  const prefersReducedMotion = useReducedMotion();
  const gradientId = useId();
  const { radius, circumference, clampedPercent, strokeDashoffset } = computeProgressRingGeometry(
    size,
    strokeWidth,
    percent,
  );
  const center = size / 2;

  return (
    <div
      className={cn('relative inline-flex items-center justify-center shrink-0 select-none', className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clampedPercent)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 overflow-visible"
        aria-hidden="true"
      >
        <defs>
          {/* Low-saturation cool-slate linear gradient */}
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#B8C2D1" />
            <stop offset="52%" stopColor="#6E7B8F" />
            <stop offset="100%" stopColor="#2C3242" />
          </linearGradient>
        </defs>

        {/* Subtle frosted neutral glass track */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="rgba(255, 255, 255, 0.45)"
          stroke="rgba(100, 116, 139, 0.18)"
          strokeWidth={strokeWidth}
        />

        {/* Smooth animated low-saturation slate-gray progress arc */}
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReducedMotion ? false : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : {
                  duration: 0.95,
                  delay,
                  ease: [0.22, 1, 0.36, 1],
                }
          }
          style={{
            filter: 'drop-shadow(0 2px 5px rgba(44, 50, 66, 0.18))',
          }}
        />
      </svg>

      {/* Center tabular percentage readout with plain round 0 */}
      <span className="absolute inset-0 flex items-center justify-center text-[12px] font-bold text-[#1E293B] stat-number">
        <DigitScroll value={`${Math.round(clampedPercent)}%`} delay={delay + 0.08} />
      </span>
    </div>
  );
}
