import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveAuthenticatedUser } from './authenticatedUserPolicy.js';

describe('authenticated user policy', () => {
  const users = [
    { id: 'admin-1', name: 'admin', role: 'super_admin', status: 'active', sessionVersion: 2 },
    { id: 'u2', name: 'same-name', role: 'scanner', status: 'active', sessionVersion: 0 },
  ];

  it('requires every signed token, including the built-in administrator, to match an active stored account', () => {
    assert.equal(resolveAuthenticatedUser(users, { username: 'admin', role: 'super_admin', userId: 'admin-1', sv: 1 }), false);
    assert.deepEqual(resolveAuthenticatedUser(users, { username: 'admin', role: 'super_admin', userId: 'admin-1', sv: 2 }), users[0]);
  });

  it('never rebinds a token with a deleted user id to a same-named replacement account', () => {
    assert.equal(resolveAuthenticatedUser(users, { username: 'same-name', userId: 'u1', sv: 0 }), false);
    assert.deepEqual(resolveAuthenticatedUser(users, { username: 'same-name', sv: 0 }), users[1]);
  });
});
