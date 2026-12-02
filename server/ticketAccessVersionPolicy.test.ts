import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mergeTicketAccessVersion,
  normalizeTicketAccessVersion,
} from './ticketAccessVersionPolicy.js';

describe('ticket access version policy', () => {
  it('normalizes missing and invalid versions to one', () => {
    assert.equal(normalizeTicketAccessVersion(undefined), 1);
    assert.equal(normalizeTicketAccessVersion(0), 1);
    assert.equal(normalizeTicketAccessVersion(-2), 1);
    assert.equal(normalizeTicketAccessVersion('3'), 1);
    assert.equal(normalizeTicketAccessVersion(2.9), 2);
  });

  it('increments once when each sensitive ticket field changes', () => {
    const existing = {
      accessVersion: 4,
      name: 'Ada', phone: '13800138000', phoneCode: '86', idType: 'id-card', idNumber: '1001',
      eventId: 'event-1', verifyCode: 'verify-1', photo: 'photo-1', checkedIn: false,
    };

    for (const field of ['name', 'phone', 'phoneCode', 'idType', 'idNumber', 'eventId', 'verifyCode', 'photo', 'entryMode', 'entryDate', 'entryDateEnd']) {
      assert.equal(mergeTicketAccessVersion({ ...existing, [field]: 'changed', accessVersion: 99 }, existing), 5, field);
    }
    assert.equal(mergeTicketAccessVersion({ ...existing, name: 'Grace', phone: '13900139000' }, existing), 5);
  });

  it('does not increment for entry-state-only changes', () => {
    const existing = {
      accessVersion: 4,
      name: 'Ada', phone: '13800138000', phoneCode: '86', idType: 'id-card', idNumber: '1001',
      eventId: 'event-1', verifyCode: 'verify-1', photo: 'photo-1', checkedIn: false,
    };

    assert.equal(mergeTicketAccessVersion({ checkedIn: true, accessVersion: 99 }, existing), 4);
    assert.equal(mergeTicketAccessVersion({ accessVersion: 99 }, existing), 4);
  });

  it('keeps versions incrementable within a bounded safe range', () => {
    assert.equal(normalizeTicketAccessVersion(Number.MAX_SAFE_INTEGER), 1);
    assert.equal(mergeTicketAccessVersion({ name: 'changed' }, { name: 'old', accessVersion: 2_147_483_647 }), 1);
  });
});
