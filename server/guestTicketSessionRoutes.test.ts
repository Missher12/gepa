import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('guest ticket session routes', () => {
  const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const imageRoutes = readFileSync(new URL('./imageRoutes.ts', import.meta.url), 'utf8');

  it('issues a bounded guest session after a successful ticket lookup', () => {
    assert.match(server, /import \{ createGuestTicketAccessToken, guestTicketSessionMinutes, verifyGuestTicketAccessToken \} from '\.\/guestTicketSessionPolicy\.js';/);
    assert.match(server, /guestTicketSessionMinutes: guestTicketSessionMinutes\(settings\?\.guestTicketSessionMinutes\)/);
    assert.match(server, /ticketAccessToken: createGuestTicketAccessToken\(sessionSecret,/);
    assert.match(server, /ticketAccessExpiresAt: ticketAccessExpiresAt/);
  });

  it('uses the signed ticket session for QR, status, and photo authorization', () => {
    assert.match(server, /const guestTicketAccess = guestTicketAccessClaims\(ticket, ticketAccessToken\);/);
    assert.match(server, /\(!guestTicketAccess && \(!name \|\| !phone \|\| !idNumber \|\| !verifyCode\)\)/);
    assert.match(server, /const hasStatusAccess = isAdminRole \|\| !!guestTicketAccess \|\| canReadTicketStatus/);
    assert.match(imageRoutes, /verifyGuestTicketAccess\?: \(token: unknown\)/);
    assert.match(imageRoutes, /!!claims\s*&& claims\.ticketId === ticket\.id\s*&& claims\.eventId === ticket\.eventId/);
    assert.match(imageRoutes, /claims\.accessVersion === normalizeTicketAccessVersion\(ticket\.accessVersion\)/);
  });
});
