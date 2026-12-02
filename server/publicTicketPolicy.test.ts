import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_TICKETS,
  GuestTicketCreationError,
  assertGuestTicketCanBeCreated,
  canCreateGuestTicket,
  createUniqueTicketNumber,
} from './publicTicketPolicy.js';

describe('public guest ticket policy', () => {
  it('blocks public ticket creation by default', () => {
    assert.equal(canCreateGuestTicket(undefined), false);
    assert.equal(canCreateGuestTicket({}), false);
    assert.equal(canCreateGuestTicket({ allowSelfRegistration: false }), false);
  });

  it('allows public ticket creation only when self registration is explicitly enabled', () => {
    assert.equal(canCreateGuestTicket({ allowSelfRegistration: true }), true);
  });

  it('rejects creation when the locked state has reached ticket capacity', () => {
    const tickets = Array.from({ length: MAX_TICKETS }, (_, index) => ({
      id: `ticket-${index}`,
      eventId: 'event-1',
    }));

    assert.throws(
      () => assertGuestTicketCanBeCreated(tickets, 'event-1', 'passport:P-100'),
      (error: unknown) => {
        assert.equal(error instanceof GuestTicketCreationError, true);
        assert.equal((error as GuestTicketCreationError).status, 409);
        assert.match((error as Error).message, /容量/);
        return true;
      },
    );
  });

  it('rejects a normalized identity already ticketed in the same event', () => {
    assert.throws(
      () => assertGuestTicketCanBeCreated([
        { eventId: 'event-1', idType: 'passport', idNumber: ' p-001 ' },
      ], 'event-1', 'passport:P-001'),
      (error: unknown) => {
        assert.equal(error instanceof GuestTicketCreationError, true);
        assert.equal((error as GuestTicketCreationError).status, 409);
        assert.match((error as Error).message, /查询|赠票/);
        return true;
      },
    );
  });

  it('allows the same normalized identity to receive a ticket for another event', () => {
    assert.doesNotThrow(() => assertGuestTicketCanBeCreated(
      [{ eventId: 'event-2', idType: 'passport', idNumber: 'p-001' }],
      'event-1',
      'passport:P-001',
    ));
  });

  it('creates a prefixed six-character number on the first attempt', () => {
    const ticketNumber = createUniqueTicketNumber(
      '  summer-2026  ',
      [],
      () => Buffer.from([0, 1, 2, 3, 4, 5]),
    );

    assert.equal(ticketNumber, 'summer-2ABCDEF');
  });

  it('retries after a ticket-number collision', () => {
    let attempts = 0;
    const ticketNumber = createUniqueTicketNumber(
      'VIP',
      ['vipabcdef'],
      () => {
        attempts += 1;
        return Buffer.from(attempts === 1 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11]);
      },
    );

    assert.equal(ticketNumber, 'VIPGHJKLM');
    assert.equal(attempts, 2);
  });

  it('fails after eight colliding ticket-number attempts', () => {
    let attempts = 0;
    assert.throws(
      () => createUniqueTicketNumber(
        'VIP',
        ['vipabcdef'],
        () => {
          attempts += 1;
          return Buffer.from([0, 1, 2, 3, 4, 5]);
        },
      ),
      (error: unknown) => {
        assert.equal(error instanceof GuestTicketCreationError, true);
        assert.equal((error as GuestTicketCreationError).status, 503);
        assert.match((error as Error).message, /票号/);
        return true;
      },
    );
    assert.equal(attempts, 8);
  });
});
