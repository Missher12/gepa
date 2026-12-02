import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cooldownRemainingSeconds } from './ticketCooldown.ts';

describe('ticket cooldown display', () => {
  it('uses the server deadline instead of a browser-local countdown origin', () => {
    assert.equal(cooldownRemainingSeconds('2026-07-13T05:54:31.000Z', Date.parse('2026-07-13T05:49:31.100Z')), 300);
    assert.equal(cooldownRemainingSeconds('2026-07-13T05:54:31.000Z', Date.parse('2026-07-13T05:54:31.001Z')), 0);
  });
});
