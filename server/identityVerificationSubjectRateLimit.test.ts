import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('identity verification cost guard', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

  it('counts subjects for both authenticated and exhibitor-session verification routes', () => {
    assert.match(source, /function rateLimitIdentityVerificationSubjects/);
    assert.match(source, /IDENTITY_VERIFICATION_SUBJECT_LIMIT = 1_100/);
    assert.match(source, /subjects\.length/);
    assert.equal((source.match(/rateLimitIdentityVerificationSubjects,/g) || []).length, 2);
  });
});
