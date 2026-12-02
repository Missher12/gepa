import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canConfirmResolvedScan } from './scanConfirmationPolicy.js';

describe('scan confirmation policy', () => {
  it('waits for authoritative ticket details before enabling check-in', () => {
    assert.equal(canConfirmResolvedScan('loading', null), false);
    assert.equal(canConfirmResolvedScan('error', null), false);
    assert.equal(canConfirmResolvedScan('ready', {}), true);
  });

  it('does not allow invalid or out-of-date tickets to be confirmed', () => {
    assert.equal(canConfirmResolvedScan('ready', { _isForged: true }), false);
    assert.equal(canConfirmResolvedScan('ready', { _isNotYet: true }), false);
    assert.equal(canConfirmResolvedScan('ready', { _isExpired: true }), false);
  });
});
