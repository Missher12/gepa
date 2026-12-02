import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergeAuthoritativeTicketCheckIn } from './ticketCheckInState.ts';

describe('authoritative ticket check-in state', () => {
  it('updates the ticket and adds a server-confirmed record without duplicate rows', () => {
    const first = mergeAuthoritativeTicketCheckIn(
      [{ id: 't1', status: 'pending' }],
      [],
      { ticket: { id: 't1', status: 'entered' }, record: { id: 'r1', ticketId: 't1' } },
    );
    assert.deepEqual(first.tickets, [{ id: 't1', status: 'entered' }]);
    assert.deepEqual(first.records, [{ id: 'r1', ticketId: 't1' }]);

    const repeated = mergeAuthoritativeTicketCheckIn(first.tickets, first.records, { ticket: { id: 't1', status: 'entered' }, record: { id: 'r1', ticketId: 't1' } });
    assert.equal(repeated.records.length, 1);
  });
});
