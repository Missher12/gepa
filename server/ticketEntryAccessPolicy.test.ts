import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canReviseTicketEntry } from './ticketEntryAccessPolicy.js';

describe('ticket entry revision access policy', () => {
  it('limits manual ticket entry changes to ticket administrators', () => {
    assert.equal(canReviseTicketEntry('super_admin'), true);
    assert.equal(canReviseTicketEntry('admin'), true);
    assert.equal(canReviseTicketEntry('ticket_admin'), true);
    assert.equal(canReviseTicketEntry('event_admin'), false);
    assert.equal(canReviseTicketEntry('scanner'), false);
    assert.equal(canReviseTicketEntry(undefined), false);
  });
});
