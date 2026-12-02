import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('workflow-preserving hardening integration', () => {
  const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const imageRoutes = readFileSync(new URL('./imageRoutes.ts', import.meta.url), 'utf8');

  it('enforces public ticket capacity, duplicate identity, and unique numbers inside the locked route', () => {
    assert.match(server, /assertGuestTicketCanBeCreated\(tickets, event\.id, identity\.key\)/);
    assert.match(server, /createUniqueTicketNumber\(state\.settings\?\.ticketPrefix, tickets\.map/);
    assert.doesNotMatch(server, /state\.tickets = \[ticket, \.\.\.tickets\]\.slice\(0, 10000\)/);
  });

  it('binds every guest ticket session to the current server-owned access version', () => {
    assert.match(server, /accessVersion: normalizeTicketAccessVersion\(ticket\.accessVersion\)/);
    assert.match(server, /claims\.accessVersion !== normalizeTicketAccessVersion\(ticket\?\.accessVersion\)/);
    assert.match(imageRoutes, /claims\.accessVersion === normalizeTicketAccessVersion\(ticket\.accessVersion\)/);
  });

  it('stores new public ticket photos as protected files rather than state data URLs', () => {
    assert.match(server, /const protectedTicketPhotoStorage = createImageStorage/);
    assert.match(server, /protectedTicketPhotoReference\(await protectedTicketPhotoStorage\.saveFile/);
    assert.match(imageRoutes, /protectedTicketPhotoFilename\(ticket\.photo\)/);
    assert.doesNotMatch(imageRoutes, /hasPublicProof|hasTicketPhotoProof/);
    assert.match(server, /inc\.photo = protectedTicketPhotoReference\(/);
    assert.match(server, /t\.photo = protectedTicketPhotoReference\(/);
  });

  it('never decrypts business passwords into authenticated state responses', () => {
    assert.doesNotMatch(server, /ev\.businessPassword = decryptText\(ev\.businessPassword\)/);
    assert.doesNotMatch(server, /exh\.password = decryptText\(exh\.password\)/);
    assert.match(server, /redactBusinessPassword\(ev\.businessPassword\)/);
    assert.match(server, /redactBusinessPassword\(exh\.password\)/);
  });

  it('serves health summaries from one real request-metrics policy', () => {
    assert.match(server, /summarizeRequestMetrics\(apiLogs, MAX_LOGS, process\.uptime\(\)\)/);
  });

  it('repairs legacy blank exhibitor badges at startup and publishes one new state version', () => {
    assert.match(server, /repairMissingExhibitorBadgeNumbers\(data\.events, data\.signees\)/);
    assert.match(server, /data\._version = \(Number\(data\._version\) \|\| 0\) \+ 1/);
    assert.match(server, /data\.signees = badgeRepair\.signees/);
  });

  it('authorizes event identity switches and enforces signed receipts only at final write boundaries', () => {
    assert.match(server, /applyEventIdentityVerificationControl\(\{/);
    assert.match(server, /enforceIdentityVerificationForStateWrite\(\{/);
    assert.match(server, /_identityVerificationReceipts/);
  });
});
