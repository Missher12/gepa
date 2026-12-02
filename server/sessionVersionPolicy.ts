export function normalizeSessionVersion(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function nextSessionVersion(value: unknown): number {
  return normalizeSessionVersion(value) + 1;
}

export function isCurrentSessionVersion(tokenVersion: unknown, storedVersion: unknown): boolean {
  return normalizeSessionVersion(tokenVersion) === normalizeSessionVersion(storedVersion);
}
