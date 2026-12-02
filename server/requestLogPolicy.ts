export function sanitizeLogPath(input: string): string {
  const raw = String(input || '/').trim() || '/';
  try {
    return new URL(raw, 'http://local.invalid').pathname || '/';
  } catch {
    const withoutFragment = raw.split('#', 1)[0] || '/';
    const withoutQuery = withoutFragment.split('?', 1)[0] || '/';
    return withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  }
}
