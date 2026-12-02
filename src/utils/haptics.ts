export type HapticStyle = 'light' | 'medium' | 'selection' | 'success';

const HAPTIC_PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 8,
  medium: 14,
  selection: 6,
  success: [8, 28, 10],
};

export interface VibrateNavigator {
  vibrate?: (pattern: number | number[]) => boolean;
}

/**
 * Triggers a subtle iOS Haptic-Feedback inspired vibration pattern when supported.
 * Respects reduced-motion preferences and fails safely on unsupported browsers.
 */
export function triggerHaptic(
  style: HapticStyle = 'light',
  nav: VibrateNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
  reducedMotion: boolean = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false,
): boolean {
  if (reducedMotion) return false;
  if (!nav || typeof nav.vibrate !== 'function') return false;
  try {
    return Boolean(nav.vibrate(HAPTIC_PATTERNS[style]));
  } catch {
    return false;
  }
}

export function getHapticPattern(style: HapticStyle): number | number[] {
  return HAPTIC_PATTERNS[style];
}
