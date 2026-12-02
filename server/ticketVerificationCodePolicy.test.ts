import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ensureTicketVerifyCode } from './ticketVerificationCodePolicy.js';

describe('ticket verification code policy', () => {
  it('creates a server verification code for a newly saved administrator ticket', () => {
    const ticket: { id: string; name: string; verifyCode?: string } = { id: 'ticket-new', name: 'New ticket' };

    ensureTicketVerifyCode(ticket, undefined, id => `code:${id}`);

    assert.equal(ticket.verifyCode, 'code:ticket-new');
  });

  it('preserves the existing server code instead of accepting an empty client value', () => {
    const ticket = { id: 'ticket-existing', verifyCode: '' };

    ensureTicketVerifyCode(ticket, { id: 'ticket-existing', verifyCode: 'server-code' }, () => 'replacement');

    assert.equal(ticket.verifyCode, 'server-code');
  });
});
