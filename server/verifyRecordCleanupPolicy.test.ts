import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateVerifyRecordDeletion,
  hasVerifyRecordCleanupPermission,
  selectExpiredVerifyRecordIds,
} from '../shared/verifyRecordCleanupPolicy.js';

const now = new Date('2026-07-30T16:30:00.000Z');

function stateFor(overrides: Record<string, unknown> = {}) {
  return {
    events: [
      { id: 'event-active', date: '2026-07-31', dateEnd: '2026-08-01', timeZone: 'Asia/Shanghai' },
      { id: 'event-expired', date: '2026-07-01', dateEnd: '2026-07-30', timeZone: 'Asia/Shanghai' },
    ],
    tickets: [
      { id: 'ticket-active', eventId: 'event-active', entryDate: '2026-07-31', entryDateEnd: '2026-08-01' },
      { id: 'ticket-expired', eventId: 'event-expired', entryDate: '2026-07-01', entryDateEnd: '2026-07-30' },
    ],
    signees: [
      { id: 'signee-active', eventId: 'event-active' },
      { id: 'signee-expired', eventId: 'event-expired' },
    ],
    verifyRecords: [],
    ...overrides,
  };
}

describe('verify record cleanup policy', () => {
  it('allows an authorized failed record to be deleted individually while its event is active', () => {
    const record = {
      id: 'record-failed',
      ticketId: 'ticket-active',
      eventId: 'event-active',
      status: 'failed',
    };

    assert.deepEqual(
      evaluateVerifyRecordDeletion(stateFor(), ['tickets'], record, now),
      {
        allowed: true,
        expired: false,
        eventId: 'event-active',
        reason: 'failed',
      },
    );
  });

  it('keeps successful records while their ticket remains active', () => {
    const decision = evaluateVerifyRecordDeletion(stateFor(), ['tickets'], {
      id: 'record-active',
      ticketId: 'ticket-active',
      eventId: 'event-active',
      status: 'success',
    }, now);

    assert.deepEqual(decision, {
      allowed: false,
      expired: false,
      eventId: 'event-active',
      reason: 'active',
    });
  });

  it('allows successful ticket records after the ticket entry period expires', () => {
    const decision = evaluateVerifyRecordDeletion(stateFor(), ['tickets'], {
      id: 'record-expired-ticket',
      ticketId: 'ticket-expired',
      status: 'success',
    }, now);

    assert.deepEqual(decision, {
      allowed: true,
      expired: true,
      eventId: 'event-expired',
      reason: 'expired',
    });
  });

  it('resolves attendee expiry through the signee event', () => {
    const decision = evaluateVerifyRecordDeletion(stateFor(), ['events'], {
      id: 'record-expired-attendee',
      signeeId: 'signee-expired',
      status: 'success',
    }, now);

    assert.deepEqual(decision, {
      allowed: true,
      expired: true,
      eventId: 'event-expired',
      reason: 'expired',
    });
  });

  it('treats the signee event as authoritative over a stale record event id', () => {
    const decision = evaluateVerifyRecordDeletion(stateFor(), ['events'], {
      id: 'record-stale-event',
      signeeId: 'signee-active',
      eventId: 'event-expired',
      status: 'success',
    }, now);

    assert.deepEqual(decision, {
      allowed: false,
      expired: false,
      eventId: 'event-active',
      reason: 'active',
    });
  });

  it('allows authorized cleanup of orphaned successful records', () => {
    const decision = evaluateVerifyRecordDeletion(stateFor(), ['all'], {
      id: 'record-orphan',
      ticketId: 'ticket-missing',
      status: 'success',
    }, now);

    assert.deepEqual(decision, {
      allowed: true,
      expired: false,
      eventId: undefined,
      reason: 'missing-association',
    });
  });

  it('uses the linked event timezone when comparing business dates', () => {
    const state = stateFor({
      events: [{ id: 'event-rollover', date: '2026-07-30', timeZone: 'Asia/Shanghai' }],
      tickets: [{ id: 'ticket-rollover', eventId: 'event-rollover', entryDate: '2026-07-30' }],
    });

    const decision = evaluateVerifyRecordDeletion(state, ['tickets'], {
      id: 'record-rollover',
      ticketId: 'ticket-rollover',
      status: 'success',
    }, now);

    assert.equal(decision.expired, true);
    assert.equal(decision.reason, 'expired');
  });

  it('keeps ticket and attendee cleanup permissions isolated', () => {
    const ticketRecord = { id: 'ticket-record', ticketId: 'ticket-expired', status: 'success' };
    const attendeeRecord = { id: 'attendee-record', signeeId: 'signee-expired', status: 'success' };

    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['tickets'], ticketRecord, now).allowed, true);
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['tickets'], attendeeRecord, now).reason, 'forbidden');
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['events'], ticketRecord, now).reason, 'forbidden');
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['sign_in'], attendeeRecord, now).allowed, true);
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['data_cleaning'], attendeeRecord, now).allowed, true);
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['all'], ticketRecord, now).allowed, true);
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['all'], attendeeRecord, now).allowed, true);
    assert.equal(evaluateVerifyRecordDeletion(stateFor(), ['scan'], ticketRecord, now).reason, 'forbidden');
  });

  it('selects only expired records in the requested event and permitted scope', () => {
    const state = stateFor({
      verifyRecords: [
        { id: 'expired-ticket-success', ticketId: 'ticket-expired', status: 'success' },
        { id: 'expired-ticket-failed', ticketId: 'ticket-expired', status: 'failed' },
        { id: 'active-ticket-failed', ticketId: 'ticket-active', status: 'failed' },
        { id: 'expired-attendee', signeeId: 'signee-expired', status: 'success' },
      ],
    });

    assert.deepEqual(
      selectExpiredVerifyRecordIds(state, ['tickets'], 'event-expired', now),
      ['expired-ticket-success', 'expired-ticket-failed'],
    );
    assert.deepEqual(
      selectExpiredVerifyRecordIds(state, ['events'], 'event-expired', now),
      ['expired-attendee'],
    );
    assert.deepEqual(
      selectExpiredVerifyRecordIds(state, ['all'], 'event-active', now),
      [],
    );
    assert.deepEqual(selectExpiredVerifyRecordIds(state, ['scan'], undefined, now), []);
  });

  it('detects whether a permission set has any cleanup scope', () => {
    assert.equal(hasVerifyRecordCleanupPermission(['all']), true);
    assert.equal(hasVerifyRecordCleanupPermission(['tickets']), true);
    assert.equal(hasVerifyRecordCleanupPermission(['events']), true);
    assert.equal(hasVerifyRecordCleanupPermission(['sign_in']), true);
    assert.equal(hasVerifyRecordCleanupPermission(['data_cleaning']), true);
    assert.equal(hasVerifyRecordCleanupPermission(['scan']), false);
    assert.equal(hasVerifyRecordCleanupPermission([]), false);
  });
});
