import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ticketCooldownEndsAt } from './ticketCooldownPolicy.js';

describe('ticket cooldown policy', () => {
  it('returns the authoritative multi-entry cooldown deadline from the latest successful scan', () => {
    const end = ticketCooldownEndsAt(
      { id: 'ticket-1', entryMode: 'multiple' },
      [{ ticketId: 'ticket-1', status: 'success', time: '2026-07-13T05:49:31.000Z' }],
      5,
    );
    assert.equal(end, '2026-07-13T05:54:31.000Z');
  });

  it('does not impose a cooldown on a single-entry ticket or invalid scan record', () => {
    assert.equal(ticketCooldownEndsAt({ id: 'ticket-1', entryMode: 'single' }, [], 5), null);
    assert.equal(ticketCooldownEndsAt({ id: 'ticket-1', entryMode: 'multiple' }, [{ ticketId: 'ticket-1', status: 'success', time: 'invalid' }], 5), null);
  });
});
