export interface ProgressRingGeometry {
  radius: number;
  circumference: number;
  clampedPercent: number;
  strokeDashoffset: number;
}

/**
 * Computes SVG stroke geometry for a smooth circular progress ring.
 */
export function computeProgressRingGeometry(
  size: number,
  strokeWidth: number,
  percent: number,
): ProgressRingGeometry {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 56;
  const safeStroke = Number.isFinite(strokeWidth) && strokeWidth > 0 ? Math.min(strokeWidth, safeSize / 2) : 5;
  const radius = Math.max(1, (safeSize - safeStroke) / 2);
  const circumference = 2 * Math.PI * radius;
  const clampedPercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const strokeDashoffset = circumference * (1 - clampedPercent / 100);

  return {
    radius,
    circumference,
    clampedPercent,
    strokeDashoffset,
  };
}
