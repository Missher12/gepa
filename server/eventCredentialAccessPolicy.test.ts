import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canRevealEventCredential } from './eventCredentialAccessPolicy.ts';

describe('event credential access policy', () => {
  it('allows full and event administrators', () => {
    assert.equal(canRevealEventCredential('super_admin'), true);
    assert.equal(canRevealEventCredential('admin'), true);
    assert.equal(canRevealEventCredential('event_admin'), true);
  });

  it('denies ticketing, scanner, and unknown roles', () => {
    assert.equal(canRevealEventCredential('ticket_admin'), false);
    assert.equal(canRevealEventCredential('scanner'), false);
    assert.equal(canRevealEventCredential(''), false);
    assert.equal(canRevealEventCredential(undefined), false);
    assert.equal(canRevealEventCredential('unknown'), false);
  });
});
