import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createIdentityVerificationReceiptMatcher,
  identityVerificationActorBindingForSession,
  issueIdentityVerificationReceipt,
  normalizeIdentityVerificationSubject,
  verifyIdentityVerificationReceipt,
} from './identityVerificationReceipt.js';

const secret = 'receipt-secret-'.padEnd(48, 'r');

function issue(overrides: Partial<Parameters<typeof issueIdentityVerificationReceipt>[0]> = {}) {
  return issueIdentityVerificationReceipt({
    secret,
    eventId: 'evt-1',
    actorBinding: 'user:user-1',
    name: ' 张三 ',
    idNumber: '11010519491231002x',
    provider: 'tencent_faceid',
    nowMs: 1_000,
    ...overrides,
  });
}

function verify(token: string, overrides: Partial<Parameters<typeof verifyIdentityVerificationReceipt>[0]> = {}) {
  return verifyIdentityVerificationReceipt({
    token,
    secret,
    eventId: 'evt-1',
    actorBinding: 'user:user-1',
    name: '张三',
    idNumber: '11010519491231002X',
    nowMs: 2_000,
    ...overrides,
  });
}

describe('identity verification receipt', () => {
  it('normalizes the exact subject used by the provider and final write', () => {
    assert.deepEqual(normalizeIdentityVerificationSubject('  张三  ', ' 11010519491231002x '), {
      name: '张三',
      idNumber: '11010519491231002X',
    });
    assert.deepEqual(normalizeIdentityVerificationSubject('ＡＢＣ', 'abc'), {
      name: 'ＡＢＣ',
      idNumber: 'ABC',
    });
  });

  it('issues a short-lived opaque receipt with no plaintext identity data', () => {
    const issued = issue();
    assert.equal(issued.token.includes('张三'), false);
    assert.equal(issued.token.includes('11010519491231002X'), false);
    assert.equal(issued.expiresAt, 1_000 + 15 * 60 * 1_000);
    assert.deepEqual(verify(issued.token), {
      valid: true,
      provider: 'tencent_faceid',
      verifiedAt: new Date(1_000).toISOString(),
      expiresAt: issued.expiresAt,
    });
  });

  it('rejects tampered, expired, cross-event, cross-actor, and changed-subject receipts', () => {
    const { token } = issue();
    const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
    assert.equal(verify(tampered).valid, false);
    assert.equal(verify(token, { nowMs: 1_000 + 15 * 60 * 1_000 + 1 }).valid, false);
    assert.equal(verify(token, { eventId: 'evt-2' }).valid, false);
    assert.equal(verify(token, { actorBinding: 'user:user-2' }).valid, false);
    assert.equal(verify(token, { name: '李四' }).valid, false);
    assert.equal(verify(token, { idNumber: '110105194912310011' }).valid, false);
    assert.equal(verify('', {}).valid, false);
  });

  it('derives an opaque stable actor binding for exhibitor sessions', () => {
    const binding = identityVerificationActorBindingForSession('session-token-secret', secret);
    assert.match(binding, /^exhibitor:[a-f0-9]{64}$/);
    assert.equal(binding.includes('session-token-secret'), false);
    assert.equal(binding, identityVerificationActorBindingForSession('session-token-secret', secret));
    assert.notEqual(binding, identityVerificationActorBindingForSession('another-session', secret));
  });

  it('indexes a receipt batch once and matches only its signed subjects', () => {
    const first = issue({ name: '张三', idNumber: '11010519491231002X' });
    const second = issue({ name: '李四', idNumber: '110105194912310011' });
    const match = createIdentityVerificationReceiptMatcher({
      tokens: [first.token, 'invalid-token', second.token],
      secret,
      actorBinding: 'user:user-1',
      nowMs: 2_000,
    });
    assert.equal(match('evt-1', '张三', '11010519491231002X').valid, true);
    assert.equal(match('evt-1', '李四', '110105194912310011').valid, true);
    assert.equal(match('evt-1', '王五', '11010519491231002X').valid, false);
    assert.equal(match('evt-2', '张三', '11010519491231002X').valid, false);
  });
});
