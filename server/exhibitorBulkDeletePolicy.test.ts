import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  deleteExhibitorsFromState,
  ExhibitorBulkDeleteError,
  MAX_EXHIBITOR_BULK_DELETE,
} from './exhibitorBulkDeletePolicy.js';
import { ExhibitorOwnershipError } from './exhibitorOwnershipPolicy.js';

const creator = {
  userId: 'user-a',
  username: '招商甲',
  role: 'event_admin',
  permissions: ['events'],
};

function makeState() {
  return {
    _version: 7,
    settings: { systemName: 'Verify' },
    events: [
      {
        id: 'event-a',
        title: '活动 A',
        exhibitors: [
          { id: 'exh-own-1', name: '自有一', createdByUserId: 'user-a' },
          { id: 'exh-own-2', name: '自有二', createdByUserId: 'user-a' },
          { id: 'exh-foreign', name: '其他来源', createdByUserId: 'user-b' },
          { id: 'exh-legacy', name: '历史展商' },
        ],
      },
      {
        id: 'event-b',
        title: '活动 B',
        exhibitors: [{ id: 'exh-other-event', createdByUserId: 'user-a' }],
      },
    ],
    signees: [
      { id: 'signee-own-1', eventId: 'event-a', exhibitorId: 'exh-own-1' },
      { id: 'signee-own-2', eventId: 'event-a', exhibitorId: 'exh-own-2' },
      { id: 'signee-foreign', eventId: 'event-a', exhibitorId: 'exh-foreign' },
      { id: 'signee-other-event', eventId: 'event-b', exhibitorId: 'exh-other-event' },
      { id: 'signee-unlinked', eventId: 'event-a' },
    ],
    tickets: [
      { id: 'ticket-a', eventId: 'event-a' },
      { id: 'ticket-b', eventId: 'event-b' },
    ],
    verifyRecords: [
      { id: 'verify-own-1', eventId: 'event-a', signeeId: 'signee-own-1' },
      { id: 'verify-own-2', eventId: 'event-a', signeeId: 'signee-own-2' },
      { id: 'verify-foreign', eventId: 'event-a', signeeId: 'signee-foreign' },
      { id: 'verify-other-event', eventId: 'event-b', signeeId: 'signee-other-event' },
      { id: 'verify-ticket', eventId: 'event-a', ticketId: 'ticket-a' },
      { id: 'verify-unlinked', eventId: 'event-a' },
    ],
  };
}

describe('atomic exhibitor bulk delete policy', () => {
  it('removes selected exhibitors, their signees, and linked verification records without mutating input', () => {
    const state = makeState();
    const snapshot = structuredClone(state);

    const result = deleteExhibitorsFromState({
      state,
      eventId: 'event-a',
      exhibitorIds: ['exh-own-1', 'exh-own-2'],
      actor: creator,
    });

    assert.deepEqual(result.deletedExhibitorIds, ['exh-own-1', 'exh-own-2']);
    assert.equal(result.deletedExhibitorCount, 2);
    assert.equal(result.deletedSigneeCount, 2);
    assert.equal(result.deletedVerifyRecordCount, 2);
    assert.deepEqual(result.nextState.events[0].exhibitors.map((item: any) => item.id), ['exh-foreign', 'exh-legacy']);
    assert.deepEqual(result.nextState.signees.map((item: any) => item.id), [
      'signee-foreign',
      'signee-other-event',
      'signee-unlinked',
    ]);
    assert.deepEqual(result.nextState.verifyRecords.map((item: any) => item.id), [
      'verify-foreign',
      'verify-other-event',
      'verify-ticket',
      'verify-unlinked',
    ]);
    assert.deepEqual(result.nextState.tickets, state.tickets);
    assert.equal(result.nextState.events[1], state.events[1]);
    assert.deepEqual(state, snapshot, 'input state must remain unchanged');
  });

  it('deduplicates target ids and reports actual deletion counts once', () => {
    const result = deleteExhibitorsFromState({
      state: makeState(),
      eventId: 'event-a',
      exhibitorIds: ['exh-own-1', 'exh-own-1'],
      actor: creator,
    });

    assert.deepEqual(result.deletedExhibitorIds, ['exh-own-1']);
    assert.equal(result.deletedExhibitorCount, 1);
    assert.equal(result.deletedSigneeCount, 1);
    assert.equal(result.deletedVerifyRecordCount, 1);
  });

  it('rejects a mixed-owner batch before returning any changed state', () => {
    const state = makeState();
    const snapshot = structuredClone(state);

    assert.throws(
      () => deleteExhibitorsFromState({
        state,
        eventId: 'event-a',
        exhibitorIds: ['exh-own-1', 'exh-foreign'],
        actor: creator,
      }),
      (error: unknown) => error instanceof ExhibitorOwnershipError && error.status === 403,
    );
    assert.deepEqual(state, snapshot);
  });

  it('allows a super administrator to delete foreign and ownerless legacy exhibitors', () => {
    const result = deleteExhibitorsFromState({
      state: makeState(),
      eventId: 'event-a',
      exhibitorIds: ['exh-foreign', 'exh-legacy'],
      actor: { userId: 'admin-1', username: '管理员', role: 'super_admin', permissions: ['events'] },
    });

    assert.deepEqual(result.deletedExhibitorIds, ['exh-foreign', 'exh-legacy']);
    assert.equal(result.deletedExhibitorCount, 2);
    assert.equal(result.deletedSigneeCount, 1);
    assert.equal(result.deletedVerifyRecordCount, 1);
  });

  it('rejects missing activities and target exhibitors', () => {
    assert.throws(
      () => deleteExhibitorsFromState({
        state: makeState(),
        eventId: 'missing-event',
        exhibitorIds: ['exh-own-1'],
        actor: creator,
      }),
      (error: unknown) => error instanceof ExhibitorBulkDeleteError
        && error.status === 404
        && error.message === '活动不存在',
    );
    assert.throws(
      () => deleteExhibitorsFromState({
        state: makeState(),
        eventId: 'event-a',
        exhibitorIds: ['exh-missing'],
        actor: creator,
      }),
      (error: unknown) => error instanceof ExhibitorBulkDeleteError
        && error.status === 404
        && error.message.includes('已不存在'),
    );
    assert.throws(
      () => deleteExhibitorsFromState({
        state: makeState(),
        eventId: 'event-a',
        exhibitorIds: ['exh-other-event'],
        actor: creator,
      }),
      (error: unknown) => error instanceof ExhibitorBulkDeleteError && error.status === 404,
    );
  });

  it('rejects empty, malformed, and oversized target lists', () => {
    const invalidLists: unknown[] = [undefined, [], [''], [123], ['exh-own-1', null]];
    for (const exhibitorIds of invalidLists) {
      assert.throws(
        () => deleteExhibitorsFromState({ state: makeState(), eventId: 'event-a', exhibitorIds, actor: creator }),
        (error: unknown) => error instanceof ExhibitorBulkDeleteError && error.status === 400,
      );
    }

    assert.throws(
      () => deleteExhibitorsFromState({
        state: makeState(),
        eventId: 'event-a',
        exhibitorIds: Array.from({ length: MAX_EXHIBITOR_BULK_DELETE + 1 }, (_, index) => `exh-${index}`),
        actor: creator,
      }),
      (error: unknown) => error instanceof ExhibitorBulkDeleteError
        && error.status === 400
        && error.message.includes(String(MAX_EXHIBITOR_BULK_DELETE)),
    );
  });
});
