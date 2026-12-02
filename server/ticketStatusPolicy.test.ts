import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { canReadFullTicketStatus } from './ticketPhotoPolicy.js';

describe('ticket status full-read policy', () => {
  const ticket = {
    name: 'Alice',
    phone: '13800138000',
    idNumber: 'ID123',
    verifyCode: 'vc123',
  };

  it('requires strong ticket proof for public full status reads', () => {
    assert.equal(canReadFullTicketStatus(ticket, { name: 'Alice', phone: '13800138000' }, false), false);
    assert.equal(canReadFullTicketStatus(ticket, { name: 'Alice', phone: '13800138000', idNumber: 'ID123', verifyCode: 'wrong' }, false), false);
    assert.equal(canReadFullTicketStatus(ticket, { name: 'Alice', phone: '13800138000', idNumber: 'id123', verifyCode: 'vc123' }, false), true);
  });

  it('allows authenticated administrators to read full status without public proof', () => {
    assert.equal(canReadFullTicketStatus(ticket, {}, true), true);
  });

  it('applies holder proof to the default public status response', () => {
    const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    assert.match(server, /const hasStatusAccess = isAdminRole \|\| !!guestTicketAccess \|\| canReadTicketStatus\(ticket, \{ idNumber, verifyCode \}, false\);/);
    assert.match(server, /if \(!hasStatusAccess\) \{/);
  });
});
