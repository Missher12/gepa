import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canReadTicketPhotoRole, canReadTicketStatus, hasTicketPhotoProof, mergeTicketPhoto } from './ticketPhotoPolicy.js';

describe('ticket photo policy', () => {
  const ticket = { id: 't1', idNumber: 'AbC123', verifyCode: 'vcode' };
  const existingPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL9WQAAAABJRU5ErkJggg==';
  const replacementPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9PJDwAAAAASUVORK5CYII=';

  it('requires both ID number and verify code for public ticket photo access', () => {
    assert.equal(hasTicketPhotoProof(ticket, { idNumber: 'abc123', verifyCode: 'vcode' }), true);
    assert.equal(hasTicketPhotoProof(ticket, { idNumber: 'abc123' }), false);
    assert.equal(hasTicketPhotoProof(ticket, { verifyCode: 'vcode' }), false);
    assert.equal(hasTicketPhotoProof(ticket, { idNumber: 'wrong', verifyCode: 'vcode' }), false);
    assert.equal(hasTicketPhotoProof(ticket, { idNumber: 'abc123', verifyCode: 'wrong' }), false);
  });

  it('allows authenticated scanners to read ticket photos needed by the scan workflow', () => {
    assert.equal(canReadTicketPhotoRole('scanner'), true);
    assert.equal(canReadTicketPhotoRole('ticket_admin'), true);
    assert.equal(canReadTicketPhotoRole('event_admin'), false);
  });

  it('requires holder proof before returning public ticket status', () => {
    assert.equal(canReadTicketStatus(ticket, {}, false), false);
    assert.equal(canReadTicketStatus(ticket, { idNumber: 'abc123' }, false), false);
    assert.equal(canReadTicketStatus(ticket, { verifyCode: 'vcode' }, false), false);
    assert.equal(canReadTicketStatus(ticket, { idNumber: 'abc123', verifyCode: 'vcode' }, false), true);
    assert.equal(canReadTicketStatus(ticket, {}, true), true);
  });

  it('preserves, replaces, and deletes photos without storing browser blob URLs', () => {
    const existing = existingPhoto;
    assert.equal(mergeTicketPhoto(undefined, existing), existing);
    assert.equal(mergeTicketPhoto('', existing), existing);
    assert.equal(mergeTicketPhoto('blob:https://example.test/local-only', existing), existing);
    assert.equal(mergeTicketPhoto('https://example.test/public-photo.png', existing), existing);
    assert.equal(mergeTicketPhoto('javascript:alert(1)', existing), existing);
    assert.equal(mergeTicketPhoto(replacementPhoto, existing), replacementPhoto);
    assert.equal(mergeTicketPhoto(null, existing), '');
  });
});
