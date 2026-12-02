import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IdentityVerificationProvider } from './identityVerificationProvider.js';
import {
  createIdentityVerificationService,
  IdentityVerificationServiceError,
} from './identityVerificationService.js';
import { verifyIdentityVerificationReceipt } from './identityVerificationReceipt.js';

const receiptSecret = 'service-receipt-secret'.padEnd(48, 's');
const validId = '11010519491231002X';

function subject(clientRef: string, overrides: Record<string, unknown> = {}) {
  return {
    clientRef,
    name: '张三',
    idType: 'idcard',
    idNumber: validId,
    ...overrides,
  };
}

describe('identity verification service', () => {
  it('uses local-only outcomes for disabled events and non-ID-card documents', async () => {
    let calls = 0;
    const provider: IdentityVerificationProvider = {
      name: 'tencent_faceid', configured: true,
      async verify() { calls += 1; return { outcome: 'verified' }; },
    };
    const service = createIdentityVerificationService({ provider, receiptSecret });
    const disabled = await service.verifySubjects({
      enabled: false, eventId: 'evt-1', actorBinding: 'user:u1', subjects: [subject('disabled')],
    });
    const passport = await service.verifySubjects({
      enabled: true,
      eventId: 'evt-1',
      actorBinding: 'user:u1',
      subjects: [subject('passport', { idType: 'passport', idNumber: 'E12345678' })],
    });
    assert.deepEqual(disabled, [{ clientRef: 'disabled', status: 'local_only' }]);
    assert.deepEqual(passport, [{ clientRef: 'passport', status: 'local_only' }]);
    assert.equal(calls, 0);
  });

  it('deduplicates subjects, caches verified results, and issues actor-bound receipts', async () => {
    let calls = 0;
    const provider: IdentityVerificationProvider = {
      name: 'tencent_faceid', configured: true,
      async verify() { calls += 1; return { outcome: 'verified', requestId: 'req-1' }; },
    };
    let nowMs = 10_000;
    const service = createIdentityVerificationService({ provider, receiptSecret, now: () => nowMs });
    const first = await service.verifySubjects({
      enabled: true,
      eventId: 'evt-1',
      actorBinding: 'user:u1',
      subjects: [subject('one'), subject('two', { name: ' 张三 ', idNumber: validId.toLowerCase() })],
    });
    assert.equal(calls, 1);
    assert.equal(first[0].status, 'verified');
    assert.equal(first[1].status, 'verified');
    assert.ok(first[0].receipt);
    assert.equal(first[0].receipt, first[1].receipt);
    assert.equal(first[0].requestId, 'req-1');
    assert.equal(verifyIdentityVerificationReceipt({
      token: first[0].receipt,
      secret: receiptSecret,
      eventId: 'evt-1',
      actorBinding: 'user:u1',
      name: '张三',
      idNumber: validId,
      nowMs,
    }).valid, true);

    nowMs += 60_000;
    const cached = await service.verifySubjects({
      enabled: true, eventId: 'evt-1', actorBinding: 'user:u1', subjects: [subject('cached')],
    });
    assert.equal(calls, 1);
    assert.equal(cached[0].status, 'verified');
  });

  it('keeps independent safe negative and unavailable outcomes without receipts', async () => {
    const provider: IdentityVerificationProvider = {
      name: 'tencent_faceid', configured: true,
      async verify(input) {
        if (input.name === '不一致') return { outcome: 'mismatched' };
        if (input.name === '服务异常') throw new Error(`secret leak ${input.idNumber}`);
        return { outcome: 'not_found' };
      },
    };
    const service = createIdentityVerificationService({ provider, receiptSecret });
    const result = await service.verifySubjects({
      enabled: true,
      eventId: 'evt-1',
      actorBinding: 'user:u1',
      subjects: [
        subject('mismatch', { name: '不一致' }),
        subject('missing', { name: '查无记录' }),
        subject('error', { name: '服务异常' }),
        subject('invalid', { idNumber: '123' }),
      ],
    });
    assert.deepEqual(result.map(item => ({ clientRef: item.clientRef, status: item.status, outcome: item.outcome })), [
      { clientRef: 'mismatch', status: 'failed', outcome: 'mismatched' },
      { clientRef: 'missing', status: 'failed', outcome: 'not_found' },
      { clientRef: 'error', status: 'unavailable', outcome: 'unavailable' },
      { clientRef: 'invalid', status: 'failed', outcome: 'invalid_id' },
    ]);
    assert.equal(result.some(item => Boolean(item.receipt)), false);
    assert.equal(JSON.stringify(result).includes(validId), false);
    assert.equal(JSON.stringify(result).includes('secret leak'), false);
  });

  it('bounds provider concurrency and rejects oversized requests before provider use', async () => {
    let active = 0;
    let maximum = 0;
    let calls = 0;
    const provider: IdentityVerificationProvider = {
      name: 'tencent_faceid', configured: true,
      async verify() {
        calls += 1;
        active += 1;
        maximum = Math.max(maximum, active);
        await new Promise(resolve => setTimeout(resolve, 5));
        active -= 1;
        return { outcome: 'verified' };
      },
    };
    const service = createIdentityVerificationService({ provider, receiptSecret, maxConcurrency: 2 });
    const results = await service.verifySubjects({
      enabled: true,
      eventId: 'evt-1',
      actorBinding: 'user:u1',
      subjects: Array.from({ length: 6 }, (_, index) => subject(`row-${index}`, {
        name: `姓名${index}`,
        idNumber: `11010519491231${String(index).padStart(4, '0')}`,
      })),
    });
    assert.equal(results.length, 6);
    assert.equal(calls, 6);
    assert.equal(maximum, 2);

    await assert.rejects(
      () => service.verifySubjects({
        enabled: true,
        eventId: 'evt-1',
        actorBinding: 'user:u1',
        subjects: Array.from({ length: 51 }, (_, index) => subject(String(index))),
      }),
      (error: unknown) => error instanceof IdentityVerificationServiceError && error.status === 400,
    );
    assert.equal(calls, 6);
  });
});
