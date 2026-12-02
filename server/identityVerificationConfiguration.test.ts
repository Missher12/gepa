import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  canManageIdentityVerification,
  identityVerificationConfigurationStatus,
} from './identityVerificationConfiguration.js';

describe('identity verification configuration status', () => {
  it('requires the actual super-administrator role', () => {
    assert.equal(canManageIdentityVerification({ role: 'super_admin' }), true);
    assert.equal(canManageIdentityVerification({ role: 'event_admin', permissions: ['all'] }), false);
    assert.equal(canManageIdentityVerification(undefined), false);
  });

  it('reports readiness without returning credential values', () => {
    const waiting = identityVerificationConfigurationStatus({
      credentialsConfigured: false,
      receiptSecretConfigured: false,
    });
    assert.deepEqual(waiting, {
      provider: 'tencent_faceid',
      configured: false,
      credentialsConfigured: false,
      receiptSecretConfigured: false,
      credentialsManaged: false,
      receiptSecretManaged: false,
    });

    const ready = identityVerificationConfigurationStatus({
      credentialsConfigured: true,
      receiptSecretConfigured: true,
      credentialsManaged: true,
      receiptSecretManaged: true,
    });
    assert.equal(ready.configured, true);
    assert.equal(ready.credentialsManaged, true);
    assert.equal(ready.receiptSecretManaged, true);
    assert.equal(JSON.stringify(ready).includes('secret'), false);
  });

  it('exposes the status only through authenticated super-administrator middleware', () => {
    const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    const routeStart = server.indexOf("'/api/identity-verification/configuration'");
    const route = server.slice(routeStart, routeStart + 500);

    assert.ok(routeStart > 0);
    assert.match(route, /requireAuth/);
    assert.match(route, /requireIdentityVerificationManagement/);
    assert.doesNotMatch(route, /process\.env/);
  });

  it('accepts secret changes only through rate-limited super-administrator routes without echoing values', () => {
    const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    const routeStart = server.indexOf("app.put(\n  '/api/identity-verification/configuration'");
    const routeEnd = server.indexOf("app.post(\n  '/api/public/events/", routeStart);
    const routes = server.slice(routeStart, routeEnd);

    assert.ok(routeStart > 0);
    assert.match(routes, /requireAuth/);
    assert.match(routes, /requireIdentityVerificationManagement/);
    assert.match(routes, /rateLimitWrite/);
    assert.match(routes, /identityVerificationSecretStore\.save/);
    assert.match(routes, /identityVerificationSecretStore\.clear/);
    assert.match(routes, /addAudit/);
    assert.doesNotMatch(routes, /res\.json\([^)]*(?:secretId|secretKey|receiptSecret)/);
  });

  it('never forwards raw secret-persistence errors to the global logger', () => {
    const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    const routeStart = server.indexOf("app.put(\n  '/api/identity-verification/configuration'");
    const routeEnd = server.indexOf("app.post(\n  '/api/public/events/", routeStart);
    const routes = server.slice(routeStart, routeEnd);

    assert.match(routes, /identityVerificationSecretFailureCode\(error\)/);
    assert.doesNotMatch(routes, /next\(error\)/);
    assert.match(routes, /res\.status\(500\)\.json\(\{ error: '[^']+' \}\)/);
  });
});
