import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import {
  createGuestTicketAccessToken,
  guestTicketSessionMinutes,
  verifyGuestTicketAccessToken,
} from './guestTicketSessionPolicy.js';

describe('guest ticket access session policy', () => {
  it('uses a bounded administrator-configured cache duration', () => {
    assert.equal(guestTicketSessionMinutes(undefined), 60);
    assert.equal(guestTicketSessionMinutes('invalid'), 60);
    assert.equal(guestTicketSessionMinutes(1), 5);
    assert.equal(guestTicketSessionMinutes(61.8), 61);
    assert.equal(guestTicketSessionMinutes(2000), 1440);
  });

  it('accepts a signed ticket session only before its expiry', () => {
    const token = createGuestTicketAccessToken('session-secret', {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000,
    });

    assert.deepEqual(verifyGuestTicketAccessToken('session-secret', token, 9_999), {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000, accessVersion: 1,
    });
    assert.equal(verifyGuestTicketAccessToken('session-secret', token, 10_000), null);
  });

  it('normalizes newly issued access-version claims to a positive integer', () => {
    const token = createGuestTicketAccessToken('session-secret', {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000, accessVersion: 2.8,
    });

    assert.deepEqual(verifyGuestTicketAccessToken('session-secret', token, 9_999), {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000, accessVersion: 2,
    });

    const exact = createGuestTicketAccessToken('session-secret', {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000, accessVersion: 7,
    });
    assert.equal(verifyGuestTicketAccessToken('session-secret', exact, 9_999)?.accessVersion, 7);
  });

  it('treats legacy signed claims without an access version as version one', () => {
    const payload = Buffer.from(JSON.stringify({
      purpose: 'guest-ticket-session', ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000,
    })).toString('base64url');
    const token = `${payload}.${crypto.createHmac('sha256', 'session-secret').update(payload).digest('base64url')}`;

    assert.deepEqual(verifyGuestTicketAccessToken('session-secret', token, 9_999), {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000, accessVersion: 1,
    });
  });

  it('rejects tampered, malformed, and cross-secret tokens', () => {
    const token = createGuestTicketAccessToken('session-secret', {
      ticketId: 'ticket-1', eventId: 'event-1', expiresAt: 10_000,
    });

    assert.equal(verifyGuestTicketAccessToken('session-secret', `${token}x`, 9_999), null);
    assert.equal(verifyGuestTicketAccessToken('other-secret', token, 9_999), null);
    assert.equal(verifyGuestTicketAccessToken('session-secret', 'not-a-token', 9_999), null);
  });
});
