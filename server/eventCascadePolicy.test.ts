import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cascadeDeletedEventData } from './eventCascadePolicy.js';

describe('deleted event cascade policy', () => {
  it('removes every related person, ticket, and verification record', () => {
    const result = cascadeDeletedEventData({
      signees: [
        { id: 's-deleted', eventId: 'event-deleted' },
        { id: 's-kept', eventId: 'event-kept' },
      ],
      tickets: [
        { id: 't-deleted', eventId: 'event-deleted' },
        { id: 't-kept', eventId: 'event-kept' },
      ],
      verifyRecords: [
        { id: 'v-event', eventId: 'event-deleted' },
        { id: 'v-signee', signeeId: 's-deleted' },
        { id: 'v-ticket', ticketId: 't-deleted' },
        { id: 'v-kept', eventId: 'event-kept', ticketId: 't-kept' },
      ],
    }, ['event-deleted']);

    assert.deepEqual(result, {
      signees: [{ id: 's-kept', eventId: 'event-kept' }],
      tickets: [{ id: 't-kept', eventId: 'event-kept' }],
      verifyRecords: [{ id: 'v-kept', eventId: 'event-kept', ticketId: 't-kept' }],
    });
  });

  it('returns unchanged data when no event deletion is authorized', () => {
    const data = {
      signees: [{ id: 's-1', eventId: 'event-1' }],
      tickets: [{ id: 't-1', eventId: 'event-1' }],
      verifyRecords: [{ id: 'v-1', eventId: 'event-1' }],
    };

    assert.deepEqual(cascadeDeletedEventData(data, []), data);
  });
});
