import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCurrentSessionVersion, nextSessionVersion, normalizeSessionVersion } from './sessionVersionPolicy.js';

describe('session version policy', () => {
  it('treats missing or malformed legacy session versions as zero', () => {
    assert.equal(normalizeSessionVersion(undefined), 0);
    assert.equal(normalizeSessionVersion(null), 0);
    assert.equal(normalizeSessionVersion(-1), 0);
    assert.equal(normalizeSessionVersion(1.5), 0);
    assert.equal(normalizeSessionVersion('1'), 0);
    assert.equal(normalizeSessionVersion(3), 3);
  });

  it('increments stored versions when a password is changed', () => {
    assert.equal(nextSessionVersion(undefined), 1);
    assert.equal(nextSessionVersion(3), 4);
  });

  it('rejects tokens issued before the current password version', () => {
    assert.equal(isCurrentSessionVersion(undefined, 0), true);
    assert.equal(isCurrentSessionVersion(0, 0), true);
    assert.equal(isCurrentSessionVersion(0, 1), false);
    assert.equal(isCurrentSessionVersion(2, 1), false);
  });
});
