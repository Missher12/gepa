import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  createIdentityVerificationAttempt,
  identityVerificationTrigger,
  isCurrentIdentityVerificationResponse,
} from './identityVerificationClientPolicy.js';
import {
  clearIdentityVerificationReceipts,
  identityVerificationReceiptsForSave,
  registerIdentityVerificationReceipt,
} from './identityVerificationReceipts.js';

const validId = '11010519491231002X';

describe('identity verification client trigger policy', () => {
  it('uses remote verification only for complete mainland-ID subjects on enabled events', () => {
    assert.equal(identityVerificationTrigger({
      enabled: true, name: '张三', idType: 'idcard', idNumber: validId, composing: false,
    }), 'ready');
    assert.equal(identityVerificationTrigger({
      enabled: false, name: '张三', idType: 'idcard', idNumber: validId, composing: false,
    }), 'local_only');
    assert.equal(identityVerificationTrigger({
      enabled: true, name: '张三', idType: 'passport', idNumber: 'E12345678', composing: false,
    }), 'local_only');
    assert.equal(identityVerificationTrigger({
      enabled: true, name: '', idType: 'idcard', idNumber: validId, composing: false,
    }), 'idle');
    assert.equal(identityVerificationTrigger({
      enabled: true, name: '张三', idType: 'idcard', idNumber: validId, composing: true,
    }), 'idle');
  });

  it('increments generations, normalizes subjects, and rejects stale responses', () => {
    const first = createIdentityVerificationAttempt(3, {
      name: ' 张三 ', idType: 'idcard', idNumber: validId.toLowerCase(),
    });
    assert.deepEqual(first, {
      generation: 4,
      subject: { name: '张三', idType: 'idcard', idNumber: validId },
    });
    assert.equal(isCurrentIdentityVerificationResponse(first, 4, {
      name: '张三', idType: 'idcard', idNumber: validId,
    }), true);
    assert.equal(isCurrentIdentityVerificationResponse(first, 5, {
      name: '张三', idType: 'idcard', idNumber: validId,
    }), false);
    assert.equal(isCurrentIdentityVerificationResponse(first, 4, {
      name: '李四', idType: 'idcard', idNumber: validId,
    }), false);
  });
});

describe('identity verification in-memory receipt registry', () => {
  it('prunes expired receipts and never references browser persistence APIs', () => {
    clearIdentityVerificationReceipts();
    registerIdentityVerificationReceipt('receipt-one', 20_000, 1_000);
    registerIdentityVerificationReceipt('receipt-two', 5_000, 1_000);
    registerIdentityVerificationReceipt('receipt-one', 30_000, 2_000);
    assert.deepEqual(identityVerificationReceiptsForSave(4_000), ['receipt-one', 'receipt-two']);
    assert.deepEqual(identityVerificationReceiptsForSave(6_000), ['receipt-one']);

    const source = readFileSync(new URL('./identityVerificationReceipts.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie/);
    clearIdentityVerificationReceipts();
  });
});
