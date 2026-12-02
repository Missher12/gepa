export const securityHeaders: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: blob:; font-src 'self'; connect-src 'self'; media-src 'self'; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
};

type HeaderWriter = {
  setHeader(name: string, value: string): unknown;
};

type SecurityHeaderOptions = {
  allowSameOriginFrame?: boolean;
};

type PreviewRequest = {
  method?: unknown;
  path?: unknown;
  query?: unknown;
};

export function securityHeadersForRequest(options: SecurityHeaderOptions = {}): Record<string, string> {
  if (!options.allowSameOriginFrame) return { ...securityHeaders };
  return {
    ...securityHeaders,
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': securityHeaders['Content-Security-Policy'].replace(
      "frame-ancestors 'none'",
      "frame-ancestors 'self'",
    ),
  };
}

export function isInternalSettingsPreviewRequest(request: PreviewRequest): boolean {
  if (request.method !== 'GET') return false;
  const path = typeof request.path === 'string' ? request.path : '';
  if (path === '/api' || path.startsWith('/api/')) return false;
  if (!request.query || typeof request.query !== 'object' || Array.isArray(request.query)) return false;
  return (request.query as Record<string, unknown>)._settingsPreview === '1';
}

export function applySecurityHeaders(res: HeaderWriter, options: SecurityHeaderOptions = {}): void {
  for (const [name, value] of Object.entries(securityHeadersForRequest(options))) {
    res.setHeader(name, value);
  }
}
