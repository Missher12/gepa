import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

function source(name: string) {
  return readFileSync(new URL(name, import.meta.url), 'utf8');
}

describe('Tonggao security integration', () => {
  it('pins outbound requests to one HTTPS provider and bounds every response', () => {
    const provider = source('./tonggaoProvider.ts');
    assert.match(provider, /const TONGGAO_ORIGIN = 'https:\/\/data\.tonggao\.info'/);
    assert.match(provider, /redirect: 'error'/);
    assert.match(provider, /AbortController/);
    assert.match(provider, /maxResponseBytes/);
    assert.doesNotMatch(provider, /options\.(?:origin|host|endpoint|url)/i);
  });

  it('keeps credentials and person payloads out of state, jobs, attempts, and browser storage', () => {
    const secrets = source('./tonggaoManagedSecrets.ts');
    const store = source('./tonggaoStore.ts');
    const routes = source('./tonggaoRoutes.ts');
    assert.match(secrets, /AES-256-GCM|aes-256-gcm/i);
    assert.match(secrets, /tonggao_secret_config/);
    assert.doesNotMatch(secrets, /app_state/);
    assert.doesNotMatch(store.match(/CREATE TABLE IF NOT EXISTS tonggao_delivery_job[\s\S]*?\) ENGINE/)?.[0] || '', /payload|id_number|id_card/i);
    assert.doesNotMatch(store.match(/CREATE TABLE IF NOT EXISTS tonggao_delivery_attempt[\s\S]*?\) ENGINE/)?.[0] || '', /payload|id_number|id_card/i);
    const statusResponse = routes.match(/async function configurationStatus\(\)[\s\S]*?\n  }/)?.[0] || '';
    assert.doesNotMatch(statusResponse, /appId\s*:/);
    assert.doesNotMatch(statusResponse, /appSecret\s*:/);
  });

  it('requires live super-administrator authorization and keeps provider I/O outside state locks', () => {
    const routes = source('./tonggaoRoutes.ts');
    const server = source('./index.ts');
    assert.match(routes, /request as any\)\.user\?\.role !== 'super_admin'/);
    assert.match(routes, /const readChain = \[deps\.requireAuth, requireSuperAdministrator\]/);
    assert.match(routes, /const writeChain = \[deps\.requireAuth, requireSuperAdministrator, deps\.rateLimitWrite\]/);
    const writeBoundary = server.match(/async function writeStateLocked[\s\S]*?\n}\n/)?.[0] || '';
    assert.match(writeBoundary, /reconcileStateChange/);
    assert.doesNotMatch(writeBoundary, /pushBadges|cancelBadges|updateFace|fetch\(/);
  });

  it('starts every event and ticket switch closed and lets cancellation bypass closed delivery', () => {
    const store = source('./tonggaoStore.ts');
    assert.match(store, /delivery_enabled TINYINT\(1\) NOT NULL DEFAULT 0/);
    assert.match(store, /ticket_delivery_enabled TINYINT\(1\) NOT NULL DEFAULT 0/);
    assert.match(store, /j\.action = 'cancel' OR c\.delivery_enabled = 1/);
    assert.match(store, /j\.action = 'cancel' OR j\.population <> 'ticket' OR c\.ticket_delivery_enabled = 1/);
  });

  it('contains unexpected worker failures instead of creating unhandled rejections', () => {
    const service = source('./tonggaoService.ts');
    assert.match(service, /this\.runOnce\(\)\.catch\(/);
    assert.match(service, /onWorkerError/);
  });
});
