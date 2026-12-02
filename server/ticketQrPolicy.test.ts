import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createTicketQrToken, isCurrentTicketQrToken, ticketQrRefreshTiming } from './ticketQrPolicy.js';

describe('rotating ticket QR policy', () => {
  const secret = 'test-secret-that-is-long-enough';
  const ticketId = 'ticket-1';
  const refreshSeconds = 30;

  it('accepts the current interval and rejects an older interval after grace', () => {
    const current = createTicketQrToken(secret, ticketId, 90_000, refreshSeconds);
    const previous = createTicketQrToken(secret, ticketId, 60_000, refreshSeconds);
    const expired = createTicketQrToken(secret, ticketId, 30_000, refreshSeconds);

    assert.equal(isCurrentTicketQrToken(secret, ticketId, current, 95_000, refreshSeconds), true);
    assert.equal(isCurrentTicketQrToken(secret, ticketId, previous, 95_000, refreshSeconds), false);
    assert.equal(isCurrentTicketQrToken(secret, ticketId, expired, 95_000, refreshSeconds), false);
  });

  it('accepts the previous interval only during the two-second boundary grace', () => {
    const previous = createTicketQrToken(secret, ticketId, 9_000, 10);

    assert.equal(isCurrentTicketQrToken(secret, ticketId, previous, 10_500, 10), true);
    assert.equal(isCurrentTicketQrToken(secret, ticketId, previous, 12_001, 10), false);
  });

  it('binds a rotating code to one ticket id', () => {
    const token = createTicketQrToken(secret, ticketId, 90_000, refreshSeconds);
    assert.equal(isCurrentTicketQrToken(secret, 'ticket-2', token, 95_000, refreshSeconds), false);
  });

  it('keeps a ticket token stable only when automatic refresh is disabled', () => {
    const stableToken = createTicketQrToken(secret, ticketId, 90_000, refreshSeconds, false);

    assert.equal(isCurrentTicketQrToken(secret, ticketId, stableToken, 9_000_000, refreshSeconds, false), true);
    assert.equal(isCurrentTicketQrToken(secret, 'ticket-2', stableToken, 9_000_000, refreshSeconds, false), false);
  });

  it('derives the next refresh delay from server time and schedules after the boundary', () => {
    assert.deepEqual(ticketQrRefreshTiming(12_000, 10), {
      expiresAt: 20_000,
      refreshAfterMs: 8_150,
    });
    assert.deepEqual(ticketQrRefreshTiming(19_900, 10), {
      expiresAt: 20_000,
      refreshAfterMs: 250,
    });
    assert.deepEqual(ticketQrRefreshTiming(12_000, 10, false), {
      expiresAt: null,
      refreshAfterMs: null,
    });
  });

  it('requires the rotating token on the server-side scanner path', () => {
    const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    assert.match(server, /app\.post\('\/api\/public\/ticket-qr'/);
    assert.match(server, /createTicketQrToken\(sessionSecret, ticketId, now, refreshSeconds, autoRefreshQrCode\)/);
    assert.match(server, /ticketQrRefreshTiming\(now, refreshSeconds, autoRefreshQrCode\)/);
    assert.match(server, /\.\.\.timing/);
    assert.match(server, /isAdminRole && !isCurrentTicketQrToken\(sessionSecret, ticketId, \(req\.body \|\| \{\}\)\.qrToken/);
    assert.match(server, /ticketQrAutoRefreshEnabled\(state\.settings\)/);
  });
});
