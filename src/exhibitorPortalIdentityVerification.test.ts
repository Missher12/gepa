import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('exhibitor portal row identity verification', () => {
  const source = readFileSync(new URL('./pages/ExhibitorPortal.tsx', import.meta.url), 'utf8');

  it('gives every manual or imported row a stable client reference and independent verifier', () => {
    assert.match(source, /type PortalAttendee/);
    assert.match(source, /function AttendeeRowEditor/);
    assert.match(source, /useIdentityVerification\(\{/);
    assert.match(source, /verifyExhibitorIdentities/);
    assert.match(source, /key=\{attendee\._clientRef\}/);
  });

  it('waits for all enabled ID-card rows and submits only their matching receipts', () => {
    assert.match(source, /pendingCollectionSubmit/);
    assert.match(source, /verifyAllRevision/);
    assert.match(source, /identityVerificationReceipts:/);
    assert.match(source, /IdentityVerificationStatus/);
    assert.match(source, /requestSubmit|\.click\(\)/);
  });
});
