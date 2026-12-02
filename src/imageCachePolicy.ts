export function appendCacheKey(keys: readonly string[], key: string): string[] {
  return [...keys.filter((item) => item !== key), key];
}
