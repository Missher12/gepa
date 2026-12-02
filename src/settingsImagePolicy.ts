const localSettingsImagePattern = /^\/api\/images\/[a-zA-Z0-9_-]+\.(png|jpe?g|gif|webp)$/i;

function normalizedSource(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Persisted local files keep stable paths, so reload them through the API instead of
// trusting a browser or proxy cache to have the latest bytes.
export function shouldFetchSettingsImage(value: unknown): boolean {
  const source = normalizedSource(value);
  return !source || source.startsWith('blob:') || localSettingsImagePattern.test(source);
}

export function displaySettingsImageSource(value: unknown, loadedUrl: string): string {
  const source = normalizedSource(value);
  return shouldFetchSettingsImage(source) ? loadedUrl : source;
}
