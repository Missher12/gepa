import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applySecurityHeaders,
  isInternalSettingsPreviewRequest,
  securityHeaders,
  securityHeadersForRequest,
} from './httpSecurity.js';

describe('HTTP security headers', () => {
  it('defines the required browser security headers', () => {
    assert.equal(securityHeaders['X-Content-Type-Options'], 'nosniff');
    assert.equal(securityHeaders['X-Frame-Options'], 'DENY');
    assert.equal(securityHeaders['X-XSS-Protection'], '1; mode=block');
    assert.equal(securityHeaders['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.match(securityHeaders['Permissions-Policy'], /camera=\(self\)/);
    assert.match(securityHeaders['Content-Security-Policy'], /default-src 'self'/);
    assert.match(securityHeaders['Content-Security-Policy'], /frame-src 'self'/);
    assert.match(securityHeaders['Content-Security-Policy'], /frame-ancestors 'none'/);
    assert.match(securityHeaders['Content-Security-Policy'], /form-action 'self'/);
    assert.match(securityHeaders['Content-Security-Policy'], /object-src 'none'/);
    assert.doesNotMatch(securityHeaders['Content-Security-Policy'], /unsafe-eval/);
    assert.doesNotMatch(securityHeaders['Content-Security-Policy'], /script-src[^;]*unsafe-inline/);
    assert.equal('X-Powered-By' in securityHeaders, false);
  });

  it('applies all security headers to a response-like object', () => {
    const applied = new Map<string, string>();
    applySecurityHeaders({
      setHeader(name: string, value: string) {
        applied.set(name, value);
      },
    });

    for (const [name, value] of Object.entries(securityHeaders)) {
      assert.equal(applied.get(name), value);
    }
  });

  it('allows framing only for an exact same-origin settings preview request', () => {
    const preview = securityHeadersForRequest({ allowSameOriginFrame: true });
    assert.equal(preview['X-Frame-Options'], 'SAMEORIGIN');
    assert.match(preview['Content-Security-Policy'], /frame-ancestors 'self'/);
    assert.doesNotMatch(preview['Content-Security-Policy'], /frame-ancestors 'none'/);
    assert.match(preview['Content-Security-Policy'], /script-src 'self'/);
    assert.doesNotMatch(preview['Content-Security-Policy'], /unsafe-eval/);
    assert.equal(securityHeaders['X-Frame-Options'], 'DENY');
  });

  it('never treats API, write, or unmarked page requests as a settings preview', () => {
    assert.equal(isInternalSettingsPreviewRequest({ method: 'GET', path: '/login', query: { _settingsPreview: '1' } }), true);
    assert.equal(isInternalSettingsPreviewRequest({ method: 'GET', path: '/api/state', query: { _settingsPreview: '1' } }), false);
    assert.equal(isInternalSettingsPreviewRequest({ method: 'POST', path: '/login', query: { _settingsPreview: '1' } }), false);
    assert.equal(isInternalSettingsPreviewRequest({ method: 'GET', path: '/login', query: {} }), false);
    assert.equal(isInternalSettingsPreviewRequest({ method: 'GET', path: '/login', query: { _settingsPreview: ['1'] } }), false);
  });
});
