import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRateLimiter, normalizeRateLimitSetting, rateLimitKey, rateLimitSubjectKey } from './rateLimit.js';

describe('rate limiter', () => {
  it('allows requests up to the limit and blocks for the full request window', () => {
    const limiter = createRateLimiter();
    assert.equal(limiter.check('ip-1', 2, 60_000, 1_000), true);
    assert.equal(limiter.check('ip-1', 2, 60_000, 2_000), true);
    assert.equal(limiter.check('ip-1', 2, 60_000, 3_000), false);
    assert.equal(limiter.check('ip-1', 2, 60_000, 12_000), false);
    assert.equal(limiter.check('ip-1', 2, 60_000, 14_000), false);
    assert.equal(limiter.check('ip-1', 2, 60_000, 61_001), true);
  });

  it('resets after the request window expires', () => {
    const limiter = createRateLimiter();
    assert.equal(limiter.check('ip-2', 1, 100, 1_000), true);
    assert.equal(limiter.check('ip-2', 1, 100, 1_050), false);
    assert.equal(limiter.check('ip-2', 1, 100, 1_200), true);
  });

  it('can count bounded batch work by subject instead of only by request', () => {
    const limiter = createRateLimiter();
    assert.equal(limiter.check('identity:user-1', 100, 60_000, 1_000, 50), true);
    assert.equal(limiter.check('identity:user-1', 100, 60_000, 2_000, 50), true);
    assert.equal(limiter.check('identity:user-1', 100, 60_000, 3_000, 1), false);
    assert.equal(limiter.check('identity:user-2', 10, 60_000, 1_000, 11), false);
  });

  it('prunes old entries and enforces max entries', () => {
    const limiter = createRateLimiter({ maxEntries: 2 });
    assert.equal(limiter.check('a', 10, 60_000, 1_000), true);
    assert.equal(limiter.check('b', 10, 60_000, 2_000), true);
    assert.equal(limiter.check('c', 10, 60_000, 3_000), true);
    limiter.prune(3_000);
    assert.deepEqual(limiter.keys(), ['b', 'c']);
  });

  it('does not prune an active entry before its configured window expires', () => {
    const limiter = createRateLimiter();
    assert.equal(limiter.check('long-window', 10, 300_000, 1_000), true);

    limiter.prune(121_001);

    assert.deepEqual(limiter.keys(), ['long-window']);
  });

  it('resets a key after successful authentication', () => {
    const limiter = createRateLimiter();
    assert.equal(limiter.check('ip-3', 1, 60_000, 1_000), true);
    assert.equal(limiter.check('ip-3', 1, 60_000, 2_000), false);
    limiter.reset('ip-3');
    assert.equal(limiter.check('ip-3', 1, 60_000, 3_000), true);
  });

  it('keeps independent endpoint groups from consuming each other\'s quota', () => {
    const limiter = createRateLimiter();
    assert.equal(limiter.check('login:ip-4', 1, 60_000, 1_000), true);
    assert.equal(limiter.check('login:ip-4', 1, 60_000, 2_000), false);
    assert.equal(limiter.check('lookup:ip-4', 1, 60_000, 2_000), true);
  });

  it('uses the same namespaced key when resetting a successful login', () => {
    const limiter = createRateLimiter();
    const key = rateLimitKey('login', 'ip-5');
    assert.equal(limiter.check(key, 1, 60_000, 1_000), true);
    assert.equal(limiter.check(key, 1, 60_000, 2_000), false);
    limiter.reset(rateLimitKey('login', 'ip-5'));
    assert.equal(limiter.check(key, 1, 60_000, 3_000), true);
  });

  it('normalizes and hashes account subjects before storing limiter keys', () => {
    const normalized = rateLimitSubjectKey('login-account', ' Admin ');
    assert.equal(normalized, rateLimitSubjectKey('login-account', 'admin'));
    assert.notEqual(normalized, rateLimitSubjectKey('login-account', 'another-admin'));
    assert.equal(normalized.includes('admin'), false);
  });

  it('clamps persisted rate settings even when the UI is bypassed', () => {
    assert.equal(normalizeRateLimitSetting(-1, 60, 5, 100), 5);
    assert.equal(normalizeRateLimitSetting(9999, 60, 5, 100), 100);
    assert.equal(normalizeRateLimitSetting('invalid', 60, 5, 100), 60);
  });
});
