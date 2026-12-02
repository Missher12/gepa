import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  clearGuestTicketSession,
  readGuestTicketSession,
  storeGuestTicketSession,
} from './guestTicketSession.ts';

const originalLocalStorage = globalThis.localStorage;

function installStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  return values;
}

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalLocalStorage });
});

describe('guest ticket browser session', () => {
  it('restores a current session only for the matching event', () => {
    installStorage();
    storeGuestTicketSession({
      ticketId: 'ticket-1', eventId: 'event-1', accessToken: 'signed-token', expiresAt: 10_000,
      ticketNumber: 'Z123', entryMode: 'multiple', entryDate: '2026-07-13', entryDateEnd: '2026-07-14',
    });

    assert.equal(readGuestTicketSession('event-1', 9_999)?.ticketId, 'ticket-1');
    assert.equal(readGuestTicketSession('event-2', 9_999), null);
  });

  it('removes expired and malformed sessions', () => {
    const storage = installStorage();
    storeGuestTicketSession({
      ticketId: 'ticket-1', eventId: 'event-1', accessToken: 'signed-token', expiresAt: 10_000,
      entryMode: 'single', entryDate: '2026-07-13',
    });
    assert.equal(readGuestTicketSession('event-1', 10_000), null);
    assert.equal(storage.get('fitool:guest-ticket-session:event-1'), undefined);

    storage.set('fitool:guest-ticket-session:event-1', '{"ticketId":"ticket-1"}');
    assert.equal(readGuestTicketSession('event-1', 9_999), null);
    assert.equal(storage.get('fitool:guest-ticket-session:event-1'), undefined);
  });

  it('persists only token and non-sensitive ticket presentation fields', () => {
    const storage = installStorage();
    storeGuestTicketSession({
      ticketId: 'ticket-1', eventId: 'event-1', accessToken: 'signed-token', expiresAt: 10_000,
      entryMode: 'single', entryDate: '2026-07-13',
    });
    const raw = storage.get('fitool:guest-ticket-session:event-1') || '';

    assert.equal(raw.includes('name'), false);
    assert.equal(raw.includes('phone'), false);
    assert.equal(raw.includes('idNumber'), false);
    assert.equal(raw.includes('verifyCode'), false);
    assert.equal(raw.includes('photo'), false);
    assert.equal(raw.includes('qrToken'), false);
  });

  it('clears only the requested event session', () => {
    const storage = installStorage();
    storeGuestTicketSession({ ticketId: 't1', eventId: 'event-1', accessToken: 'one', expiresAt: 10_000, entryMode: 'single', entryDate: '2026-07-13' });
    storeGuestTicketSession({ ticketId: 't2', eventId: 'event-2', accessToken: 'two', expiresAt: 10_000, entryMode: 'single', entryDate: '2026-07-13' });

    clearGuestTicketSession('event-1');
    assert.equal(storage.get('fitool:guest-ticket-session:event-1'), undefined);
    assert.notEqual(storage.get('fitool:guest-ticket-session:event-2'), undefined);
  });
});
