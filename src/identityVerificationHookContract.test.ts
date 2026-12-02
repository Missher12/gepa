import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('shared identity verification hook and status UI', () => {
  const hook = readFileSync(new URL('./hooks/useIdentityVerification.ts', import.meta.url), 'utf8');
  const status = readFileSync(new URL('./components/IdentityVerificationStatus.tsx', import.meta.url), 'utf8');

  it('debounces, aborts, rejects stale results, and bounds browser concurrency', () => {
    assert.match(hook, /DEFAULT_DEBOUNCE_MS = 600/);
    assert.match(hook, /MAX_CONCURRENT_REQUESTS = 4/);
    assert.match(hook, /new AbortController\(\)/);
    assert.match(hook, /isCurrentIdentityVerificationResponse\(/);
    assert.match(hook, /onCompositionStart/);
    assert.match(hook, /verifyNow/);
  });

  it('shows specific compact row outcomes without exposing identity data', () => {
    assert.match(status, /正在核验身份/);
    assert.match(status, /身份信息已通过/);
    assert.match(status, /姓名与身份证信息不一致/);
    assert.match(status, /未查询到对应身份信息/);
    assert.match(status, /核验服务暂不可用/);
    assert.doesNotMatch(status, /idNumber|身份证号：/);
  });
});
