import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyTonggaoResult,
  isTonggaoEligible,
  projectTonggaoPeople,
  stableTonggaoCode,
  tonggaoRelevantStateChanged,
  tonggaoRetryDelayMs,
  tonggaoRevision,
} from './tonggaoPolicy.js';

const verified = {
  status: 'verified' as const,
  provider: 'tencent_faceid' as const,
  verifiedAt: '2026-08-06T00:00:00.000Z',
};

describe('Tonggao delivery policy', () => {
  it('requires trusted Tencent metadata only for mainland identity cards', () => {
    assert.equal(isTonggaoEligible({ idType: 'idcard', idNumber: '11010519491231002X' }), false);
    assert.equal(isTonggaoEligible({ idType: 'idcard', idNumber: '11010519491231002X', identityVerification: verified }), true);
    assert.equal(isTonggaoEligible({ idType: 'passport', idNumber: 'E12345678' }), true);
    assert.equal(isTonggaoEligible({ idType: 'hk_macau_taiwan', idNumber: 'H1234567890' }), true);
    assert.equal(isTonggaoEligible({ idType: 'passport', idNumber: '' }), false);
  });

  it('deduplicates an exhibitor main contact from its main signee representation', () => {
    const state = {
      events: [{
        id: 'event-1',
        title: '活动一',
        date: '2026-08-20',
        dateEnd: '2026-08-22',
        exhibitors: [{
          id: 'exh-1',
          name: '甲公司',
          boothNumber: 'A01',
          contactName: '张三',
          phone: '13800138000',
          idType: 'idcard',
          idNumber: '11010519491231002X',
          identityVerification: verified,
        }, {
          id: 'exh-2',
          name: '乙公司',
          boothNumber: 'B02',
          contactName: 'Alice',
          phone: '85212345678',
          idType: 'passport',
          idNumber: 'E12345678',
        }],
      }],
      signees: [{
        id: 'usr-main',
        eventId: 'event-1',
        exhibitorId: 'exh-1',
        badgeNumber: 'A01-01',
        name: '张三',
        phone: '13800138000',
        idType: 'idcard',
        idNumber: '11010519491231002X',
        role: '主填写人',
        identityVerification: verified,
      }, {
        id: 'usr-2',
        eventId: 'event-1',
        exhibitorId: 'exh-1',
        badgeNumber: 'A01-02',
        name: '李四',
        phone: '13900139000',
        idType: 'hk_macau_taiwan',
        idNumber: 'H1234567890',
        role: '随行人员',
      }],
      tickets: [{
        id: 'ticket-1',
        eventId: 'event-1',
        ticketNumber: 'Z000001',
        name: 'Visitor',
        phone: '13700137000',
        idType: 'passport',
        idNumber: 'P12345678',
        entryDate: '2026-08-20',
        entryDateEnd: '2026-08-22',
      }],
    };
    const base = {
      eventId: 'event-1',
      projectId: 'A001',
      permissionCodes: ['A'],
      ticketDeliveryEnabled: false,
      codeHmacKey: 'fixture-code-key-with-enough-entropy',
    };
    const attendees = projectTonggaoPeople(state, base);
    assert.deepEqual(attendees.map(item => item.canonicalKey), [
      'exhibitor:exh-1:main',
      'exhibitor:exh-2:main',
      'signee:usr-2',
    ]);
    assert.equal(attendees[0].payload.UserCode, 'A01-01');
    assert.equal(attendees[2].payload.CompanyName, '甲公司');
    assert.equal(attendees.some(item => item.population === 'ticket'), false);

    const withTickets = projectTonggaoPeople(state, { ...base, ticketDeliveryEnabled: true });
    assert.equal(withTickets.filter(item => item.population === 'ticket').length, 1);
    assert.equal(withTickets.at(-1)?.payload.UserCode, 'Z000001');
  });

  it('creates stable non-PII provider codes and revisions only for delivery fields', () => {
    const code = stableTonggaoCode('event-1', 'signee:usr-2', 'fixture-code-key-with-enough-entropy');
    assert.match(code, /^V1[A-Za-z0-9_-]{20,40}$/);
    assert.doesNotMatch(code, /event|usr|2/);
    assert.equal(code, stableTonggaoCode('event-1', 'signee:usr-2', 'fixture-code-key-with-enough-entropy'));

    const destination = { projectId: 'A001', permissionCodes: ['A'], ticketDeliveryEnabled: false };
    const payload = { Code: code, Name: '李四', IDCard: 'H1234567890', status: 'pending' };
    assert.equal(
      tonggaoRevision(payload, destination),
      tonggaoRevision({ ...payload, status: 'signed_in' }, destination),
    );
    assert.notEqual(
      tonggaoRevision(payload, destination),
      tonggaoRevision({ ...payload, Name: '李五' }, destination),
    );
  });

  it('changes the projected revision when a protected face reference changes', () => {
    const state = fixtureStateWithTicketPhoto('/api/ticket-photos/photo-a');
    const config = {
      eventId: 'event-1',
      projectId: 'A001',
      permissionCodes: ['A'],
      ticketDeliveryEnabled: true,
      codeHmacKey: 'fixture-code-key-with-enough-entropy',
    };
    const before = projectTonggaoPeople(state, config).find(item => item.canonicalKey === 'ticket:ticket-photo');
    const after = projectTonggaoPeople(
      fixtureStateWithTicketPhoto('/api/ticket-photos/photo-b'),
      config,
    ).find(item => item.canonicalKey === 'ticket:ticket-photo');

    assert.ok(before);
    assert.ok(after);
    assert.notEqual(before.revision, after.revision);
  });

  it('requires both HTTP and Tonggao business success and bounds retries', () => {
    assert.deepEqual(classifyTonggaoResult({
      httpStatus: 200,
      body: { succ: true, code: 0, requestid: 'request-1', data: '成功' },
    }), {
      ok: true,
      retryable: false,
      safeCode: 'OK',
      safeMessage: '成功',
      requestId: 'request-1',
    });
    assert.equal(classifyTonggaoResult({ httpStatus: 200, body: { succ: false, code: 12 } }).ok, false);
    assert.equal(classifyTonggaoResult({ httpStatus: 503, body: {} }).retryable, true);
    assert.equal(classifyTonggaoResult({ httpStatus: 400, body: { code: 400 } }).retryable, false);
    assert.equal(tonggaoRetryDelayMs(1, 0), 60_000);
    assert.equal(tonggaoRetryDelayMs(2, 0), 300_000);
    assert.equal(tonggaoRetryDelayMs(6, 0), null);
  });

  it('ignores unrelated state edits but detects every delivery-relevant change', () => {
    const before = fixtureStateWithTicketPhoto('/api/ticket-photos/photo-a');
    assert.equal(tonggaoRelevantStateChanged(before, {
      ...before,
      settings: { systemTitle: '新标题' },
      verifyRecords: [{ id: 'scan-1' }],
      tickets: before.tickets.map(ticket => ({ ...ticket, status: 'used' })),
    }), false);
    assert.equal(tonggaoRelevantStateChanged(before, {
      ...before,
      tickets: before.tickets.map(ticket => ({ ...ticket, name: 'Bob' })),
    }), true);
    assert.equal(tonggaoRelevantStateChanged(before, {
      ...before,
      tickets: before.tickets.map(ticket => ({ ...ticket, photo: '/api/ticket-photos/photo-b' })),
    }), true);
    assert.equal(tonggaoRelevantStateChanged(before, { ...before, tickets: [] }), true);
  });
});

function fixtureStateWithTicketPhoto(photo: string) {
  return {
    events: [{ id: 'event-1', date: '2026-08-20', dateEnd: '2026-08-22', exhibitors: [] }],
    signees: [],
    tickets: [{
      id: 'ticket-photo',
      eventId: 'event-1',
      name: 'Alice',
      idType: 'passport',
      idNumber: 'E12345678',
      photo,
    }],
  };
}
