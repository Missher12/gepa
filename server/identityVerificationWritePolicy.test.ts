import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { issueIdentityVerificationReceipt } from './identityVerificationReceipt.js';
import {
  applyEventIdentityVerificationControl,
  enforceIdentityVerificationForStateWrite,
  IdentityVerificationWriteError,
} from './identityVerificationWritePolicy.js';

const secret = 'write-policy-receipt-secret'.padEnd(48, 'w');
const validId = '11010519491231002X';

function baseState() {
  return {
    events: [{
      id: 'evt-1',
      title: '活动',
      identityVerificationEnabled: true,
      exhibitors: [{
        id: 'exh-1', contactName: '历史人员', idType: 'idcard', idNumber: '110105194912310011',
      }],
    }],
    signees: [{ id: 'sig-1', eventId: 'evt-1', name: '历史人员', idType: 'idcard', idNumber: '110105194912310011' }],
    tickets: [{ id: 'tkt-1', eventId: 'evt-1', name: '已核验人员', idType: 'idcard', idNumber: validId,
      identityVerification: { status: 'verified', provider: 'tencent_faceid', verifiedAt: '2026-08-05T00:00:00.000Z' } }],
  };
}

function receipt(name: string, idNumber: string) {
  return issueIdentityVerificationReceipt({
    secret,
    eventId: 'evt-1',
    actorBinding: 'user:u1',
    name,
    idNumber,
    provider: 'tencent_faceid',
    nowMs: 1_000,
  }).token;
}

describe('event identity verification control', () => {
  it('treats missing flags as disabled and prevents non-super-admin changes', () => {
    const existing = [{ id: 'evt-1', identityVerificationEnabled: true }];
    const incoming = [
      { id: 'evt-1', identityVerificationEnabled: false },
      { id: 'evt-2', identityVerificationEnabled: true },
    ];
    const result = applyEventIdentityVerificationControl({
      incomingEvents: incoming,
      existingEvents: existing,
      actor: { role: 'event_admin', permissions: ['events'] },
      providerConfigured: true,
    });
    assert.equal(result[0].identityVerificationEnabled, true);
    assert.equal(result[1].identityVerificationEnabled, false);
    assert.equal(incoming[0].identityVerificationEnabled, false);
    assert.equal(applyEventIdentityVerificationControl({
      incomingEvents: [{ id: 'evt-3' }], existingEvents: [], actor: { role: 'super_admin' }, providerConfigured: true,
    })[0].identityVerificationEnabled, false);
  });

  it('lets only a configured super administrator enable and always permits disabling', () => {
    assert.throws(
      () => applyEventIdentityVerificationControl({
        incomingEvents: [{ id: 'evt-1', identityVerificationEnabled: true }],
        existingEvents: [{ id: 'evt-1', identityVerificationEnabled: false }],
        actor: { role: 'super_admin' },
        providerConfigured: false,
      }),
      (error: unknown) => error instanceof IdentityVerificationWriteError && error.status === 503,
    );
    const enabled = applyEventIdentityVerificationControl({
      incomingEvents: [{ id: 'evt-1', identityVerificationEnabled: true }],
      existingEvents: [{ id: 'evt-1', identityVerificationEnabled: false }],
      actor: { role: 'super_admin' },
      providerConfigured: true,
    });
    assert.equal(enabled[0].identityVerificationEnabled, true);
    const disabled = applyEventIdentityVerificationControl({
      incomingEvents: [{ id: 'evt-1', identityVerificationEnabled: false }],
      existingEvents: [{ id: 'evt-1', identityVerificationEnabled: true }],
      actor: { role: 'super_admin' },
      providerConfigured: false,
    });
    assert.equal(disabled[0].identityVerificationEnabled, false);
  });
});

describe('identity verification final write policy', () => {
  it('allows unchanged legacy identities and preserves only server-authored verified metadata', () => {
    const existing = baseState();
    const next = structuredClone(existing);
    (next.signees[0] as any).identityVerification = {
      status: 'verified', provider: 'tencent_faceid', verifiedAt: 'forged', receipt: 'forged',
    };
    const result = enforceIdentityVerificationForStateWrite({
      existingState: existing,
      nextState: next,
      actorBinding: 'user:u1',
      receiptSecret: secret,
      receipts: [],
      nowMs: 2_000,
    });
    assert.equal((result.signees[0] as any).identityVerification, undefined);
    assert.deepEqual((result.tickets[0] as any).identityVerification, (existing.tickets[0] as any).identityVerification);
    assert.deepEqual((next.signees[0] as any).identityVerification, {
      status: 'verified', provider: 'tencent_faceid', verifiedAt: 'forged', receipt: 'forged',
    });
  });

  it('requires one valid receipt for new duplicate exhibitor and main-signee identities', () => {
    const existing = baseState();
    const next = structuredClone(existing);
    next.events[0].exhibitors.push({
      id: 'exh-2', contactName: '张三', idType: 'idcard', idNumber: validId,
    } as any);
    next.signees.push({
      id: 'sig-2', eventId: 'evt-1', exhibitorId: 'exh-2', name: '张三', idType: 'idcard', idNumber: validId,
    } as any);
    assert.throws(
      () => enforceIdentityVerificationForStateWrite({
        existingState: existing, nextState: next, actorBinding: 'user:u1', receiptSecret: secret, receipts: [], nowMs: 2_000,
      }),
      (error: unknown) => error instanceof IdentityVerificationWriteError && error.status === 409,
    );
    const result = enforceIdentityVerificationForStateWrite({
      existingState: existing,
      nextState: next,
      actorBinding: 'user:u1',
      receiptSecret: secret,
      receipts: [receipt('张三', validId)],
      nowMs: 2_000,
    });
    const exhibitor = result.events[0].exhibitors.find((item: any) => item.id === 'exh-2');
    const signee = result.signees.find((item: any) => item.id === 'sig-2');
    assert.deepEqual(exhibitor.identityVerification, signee.identityVerification);
    assert.deepEqual(signee.identityVerification, {
      status: 'verified', provider: 'tencent_faceid', verifiedAt: new Date(1_000).toISOString(),
    });
  });

  it('invalidates verification on subject changes and rejects cross-subject receipts', () => {
    const existing = baseState();
    const changed = structuredClone(existing);
    changed.tickets[0].name = '李四';
    assert.throws(() => enforceIdentityVerificationForStateWrite({
      existingState: existing,
      nextState: changed,
      actorBinding: 'user:u1',
      receiptSecret: secret,
      receipts: [receipt('张三', validId)],
      nowMs: 2_000,
    }), IdentityVerificationWriteError);
    const verified = enforceIdentityVerificationForStateWrite({
      existingState: existing,
      nextState: changed,
      actorBinding: 'user:u1',
      receiptSecret: secret,
      receipts: [receipt('李四', validId)],
      nowMs: 2_000,
    });
    assert.equal(verified.tickets[0].identityVerification.verifiedAt, new Date(1_000).toISOString());
  });

  it('uses local validation for non-ID-card documents and for disabled activities', () => {
    const existing = baseState();
    const next = structuredClone(existing);
    next.events[0].identityVerificationEnabled = false;
    next.tickets.push({ id: 'tkt-2', eventId: 'evt-1', name: 'Local', idType: 'idcard', idNumber: validId } as any);
    next.signees.push({ id: 'sig-passport', eventId: 'evt-1', name: 'Passport', idType: 'passport', idNumber: 'E12345678' } as any);
    const result = enforceIdentityVerificationForStateWrite({
      existingState: existing,
      nextState: next,
      actorBinding: 'user:u1',
      receiptSecret: secret,
      receipts: [],
      nowMs: 2_000,
    });
    assert.equal((result.tickets[1] as any).identityVerification, undefined);
    assert.equal((result.signees[1] as any).identityVerification, undefined);
    assert.equal(Object.hasOwn(result, '_identityVerificationReceipts'), false);
  });
});
