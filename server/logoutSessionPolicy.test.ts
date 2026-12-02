import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { invalidateUserSession } from './logoutSessionPolicy.js';

describe('logout session policy', () => {
  it('invalidates every signed token for the account that logs out', () => {
    const users = [
      { id: 'u-1', sessionVersion: 3 },
      { id: 'u-2', sessionVersion: 7 },
    ];

    assert.equal(invalidateUserSession(users, 'u-1'), true);
    assert.equal(users[0].sessionVersion, 4);
    assert.equal(users[1].sessionVersion, 7);
  });

  it('does not report a logout invalidation for an absent account', () => {
    assert.equal(invalidateUserSession([], 'missing'), false);
  });
});
