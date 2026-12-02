import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cleanupExpiredVerifyRecordsFromState,
  deleteVerifyRecordFromState,
  VerifyRecordCleanupError,
} from './verifyRecordCleanupService.js';

const now = new Date('2026-07-30T16:30:00.000Z');

function createState() {
  return {
    settings: { reentryCooldown: 5 },
    events: [
      { id: 'event-active', date: '2026-07-31', dateEnd: '2026-08-01', timeZone: 'Asia/Shanghai' },
      { id: 'event-expired', date: '2026-07-01', dateEnd: '2026-07-30', timeZone: 'Asia/Shanghai' },
    ],
    tickets: [
      { id: 'ticket-active', eventId: 'event-active', entryDate: '2026-07-31', entryDateEnd: '2026-08-01', status: 'entered' },
      { id: 'ticket-expired', eventId: 'event-expired', entryDate: '2026-07-01', entryDateEnd: '2026-07-30', status: 'entered' },
    ],
    signees: [
      { id: 'signee-active', eventId: 'event-active', status: 'signed_in' },
      { id: 'signee-expired', eventId: 'event-expired', status: 'signed_in' },
    ],
    verifyRecords: [
      { id: 'record-active-success', ticketId: 'ticket-active', status: 'success', type: '多次入场' },
      { id: 'record-active-failed', ticketId: 'ticket-active', status: 'failed', type: '冷却中' },
      { id: 'record-expired-ticket', ticketId: 'ticket-expired', status: 'success', type: 'VIP赠票' },
      { id: 'record-expired-attendee', signeeId: 'signee-expired', status: 'success', type: '签到核销' },
    ],
  };
}

function assertCleanupError(error: unknown, status: number) {
  assert.ok(error instanceof VerifyRecordCleanupError);
  assert.equal(error.status, status);
  return true;
}

describe('verify record cleanup service', () => {
  it('deletes an authorized failed record without changing ticket state', () => {
    const state = createState();
    const ticketBefore = structuredClone(state.tickets);
    const signeeBefore = structuredClone(state.signees);

    const deleted = deleteVerifyRecordFromState(
      state,
      ['tickets'],
      'record-active-failed',
      now,
    );

    assert.equal(deleted.id, 'record-active-failed');
    assert.equal(state.verifyRecords.some(record => record.id === deleted.id), false);
    assert.deepEqual(state.tickets, ticketBefore);
    assert.deepEqual(state.signees, signeeBefore);
  });

  it('preserves malformed legacy entries while deleting a valid target record', () => {
    const state: any = createState();
    const malformedRecords = [null, { id: 42, legacy: true }];
    state.verifyRecords.push(...malformedRecords);

    deleteVerifyRecordFromState(state, ['tickets'], 'record-active-failed', now);

    assert.equal(state.verifyRecords.includes(null), true);
    assert.equal(state.verifyRecords.some((record: any) => record?.id === 42), true);
  });

  it('rejects scanner-only deletion without mutating state', () => {
    const state = createState();
    const before = structuredClone(state);

    assert.throws(
      () => deleteVerifyRecordFromState(state, ['scan'], 'record-active-failed', now),
      error => assertCleanupError(error, 403),
    );
    assert.deepEqual(state, before);
  });

  it('returns not found for an already absent record', () => {
    const state = createState();

    assert.throws(
      () => deleteVerifyRecordFromState(state, ['all'], 'record-missing', now),
      error => assertCleanupError(error, 404),
    );
  });

  it('keeps an active successful record in place', () => {
    const state = createState();

    assert.throws(
      () => deleteVerifyRecordFromState(state, ['tickets'], 'record-active-success', now),
      error => assertCleanupError(error, 409),
    );
    assert.equal(state.verifyRecords.some(record => record.id === 'record-active-success'), true);
  });

  it('deletes an orphaned ticket record when the operator has ticket scope', () => {
    const state = createState();
    state.verifyRecords.push({
      id: 'record-orphaned-ticket',
      ticketId: 'ticket-that-no-longer-exists',
      status: 'success',
      type: '历史赠票核销',
    });

    const deleted = deleteVerifyRecordFromState(
      state,
      ['tickets'],
      'record-orphaned-ticket',
      now,
    );

    assert.equal(deleted.id, 'record-orphaned-ticket');
    assert.equal(state.verifyRecords.some(record => record.id === deleted.id), false);
  });

  it('bulk-cleans only expired records in the selected event and permission scope', () => {
    const state = createState();
    const untouchedBefore = {
      settings: structuredClone(state.settings),
      events: structuredClone(state.events),
      tickets: structuredClone(state.tickets),
      signees: structuredClone(state.signees),
    };

    const result = cleanupExpiredVerifyRecordsFromState(
      state,
      ['tickets'],
      'event-expired',
      now,
    );

    assert.deepEqual(result.deletedIds, ['record-expired-ticket']);
    assert.deepEqual(result.deletedRecords.map(record => record.id), ['record-expired-ticket']);
    assert.equal(state.verifyRecords.some(record => record.id === 'record-expired-attendee'), true);
    assert.equal(state.verifyRecords.some(record => record.id === 'record-active-failed'), true);
    assert.deepEqual(state.settings, untouchedBefore.settings);
    assert.deepEqual(state.events, untouchedBefore.events);
    assert.deepEqual(state.tickets, untouchedBefore.tickets);
    assert.deepEqual(state.signees, untouchedBefore.signees);
  });

  it('preserves malformed legacy entries during bulk cleanup', () => {
    const state: any = createState();
    state.verifyRecords.push(null, { id: 42, legacy: true });

    cleanupExpiredVerifyRecordsFromState(state, ['all'], 'event-expired', now);

    assert.equal(state.verifyRecords.includes(null), true);
    assert.equal(state.verifyRecords.some((record: any) => record?.id === 42), true);
  });

  it('returns an empty successful cleanup when no expired record matches', () => {
    const state = createState();
    const before = structuredClone(state);

    const result = cleanupExpiredVerifyRecordsFromState(
      state,
      ['all'],
      'event-active',
      now,
    );

    assert.deepEqual(result, { deletedIds: [], deletedRecords: [] });
    assert.deepEqual(state, before);
  });

  it('rejects bulk cleanup when the operator has no cleanup scope', () => {
    const state = createState();
    const before = structuredClone(state);

    assert.throws(
      () => cleanupExpiredVerifyRecordsFromState(state, ['scan'], undefined, now),
      error => assertCleanupError(error, 403),
    );
    assert.deepEqual(state, before);
  });
});
