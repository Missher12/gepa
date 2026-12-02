import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('identity verification state-write integration', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const start = source.indexOf("app.put('/api/state'");
  const end = source.indexOf('\napp.use((err:', start);
  const route = source.slice(start, end);

  it('treats receipts as transient input and protects event switch changes', () => {
    assert.match(source, /applyEventIdentityVerificationControl/);
    assert.match(route, /req\.body\?\._identityVerificationReceipts/);
    assert.match(route, /applyEventIdentityVerificationControl\(\{/);
    assert.match(route, /providerConfigured:/);
  });

  it('enforces final merged identities before persistence with the refreshed actor', () => {
    assert.match(route, /enforceIdentityVerificationForStateWrite\(\{/);
    assert.match(route, /actorBinding: `user:\$\{String\(access\.userId/);
    assert.match(route, /receiptSecret: currentIdentityVerificationReceiptSecret\(\)/);
    const enforcement = route.indexOf('enforceIdentityVerificationForStateWrite({');
    const persistence = route.lastIndexOf('writeStateLocked(conn,');
    assert.ok(enforcement >= 0 && persistence > enforcement);
  });

  it('never calls the external verification provider inside the state transaction', () => {
    assert.doesNotMatch(route, /\.verify\s*\(/);
    assert.doesNotMatch(route, /verifySubjects\s*\(/);
  });
});
