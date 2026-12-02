import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

function route(startMarker: string, endMarker: string) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, `route markers missing: ${startMarker}`);
  return source.slice(start, end);
}

describe('dedicated identity write boundaries', () => {
  it('binds exhibitor submission receipts to the current validated portal session', () => {
    const body = route("app.post('/api/public/exhibitor-submit'", "app.post('/api/public/lookup-ticket'");
    assert.match(body, /body\.identityVerificationReceipts/);
    assert.match(body, /identityVerificationActorBindingForSession\(/);
    assert.match(body, /matchIdentityVerification:/);
    assert.doesNotMatch(body, /identityVerificationService\.verifySubjects/);
  });

  it('binds atomic import receipts to the refreshed authenticated user', () => {
    const body = route("app.post('/api/events/:eventId/exhibitors/import'", "app.post('/api/events/:eventId/exhibitors/bulk-delete'");
    assert.match(body, /req\.body\?\.identityVerificationReceipts/);
    assert.match(body, /actorBinding: `user:\$\{String\(\(req as any\)\.user\?\.userId/);
    assert.match(body, /matchIdentityVerification:/);
    assert.doesNotMatch(body, /identityVerificationService\.verifySubjects/);
  });

  it('checks anonymous guest-ticket identity before locking and re-enforces the latest switch under lock', () => {
    const body = route("app.post('/api/public/guest-ticket'", "app.get('/api/me'");
    const providerCheck = body.indexOf('identityVerificationService.verifySubjects');
    const transaction = body.indexOf('withTransaction');
    assert.ok(providerCheck >= 0 && transaction > providerCheck);
    assert.match(body, /identityVerificationMetadataFromReceipts\(\{/);
    assert.match(body, /event\.identityVerificationEnabled === true/);
    assert.match(body, /身份核验配置已变更/);
    assert.equal(body.slice(transaction).includes('identityVerificationService.verifySubjects'), false);
  });
});
