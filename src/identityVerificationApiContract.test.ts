import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('identity verification client API contract', () => {
  const api = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');
  const publicApi = readFileSync(new URL('./publicApi.ts', import.meta.url), 'utf8');

  it('calls the authenticated endpoint and registers opaque receipts for final saves', () => {
    assert.match(api, /export async function verifyEventIdentities/);
    assert.match(api, /\/events\/\$\{encodeURIComponent\(eventId\)\}\/identity-verifications/);
    assert.match(api, /registerIdentityVerificationReceipt\(/);
    assert.match(api, /_identityVerificationReceipts: identityVerificationReceiptsForSave\(\)/);
  });

  it('passes receipt arrays through dedicated import and exhibitor submission requests', () => {
    assert.match(api, /JSON\.stringify\(\{ rows, identityVerificationReceipts \}\)/);
    assert.match(publicApi, /export async function verifyExhibitorIdentities/);
    assert.match(publicApi, /exhibitor-identity-verifications/);
    assert.match(publicApi, /identityVerificationReceipts\?: string\[\]/);
  });
});
