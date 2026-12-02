export function cooldownRemainingSeconds(cooldownEndsAt: string | null | undefined, now = Date.now()): number {
  const deadline = typeof cooldownEndsAt === 'string' ? Date.parse(cooldownEndsAt) : Number.NaN;
  if (!Number.isFinite(deadline)) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
