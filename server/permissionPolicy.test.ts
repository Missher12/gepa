import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { effectivePermissions, hasAnyPermission, hasPermission } from './permissionPolicy.js';

describe('server permission policy', () => {
  it('uses explicit permissions instead of trusting an elevated storage role', () => {
    const customUser = { role: 'super_admin', permissions: ['settings'] };

    assert.equal(hasPermission(customUser, 'settings'), true);
    assert.equal(hasPermission(customUser, 'users'), false);
    assert.equal(hasPermission(customUser, 'tickets'), false);
  });

  it('treats an explicit empty permission list as no access', () => {
    const customUser = { role: 'super_admin', permissions: [] };

    assert.deepEqual(effectivePermissions(customUser), []);
    assert.equal(hasPermission(customUser, 'settings'), false);
    assert.equal(hasPermission(customUser, 'users'), false);
  });

  it('falls back to the established role preset for legacy users without a permission list', () => {
    assert.equal(hasPermission({ role: 'event_admin' }, 'events'), true);
    assert.equal(hasPermission({ role: 'event_admin' }, 'tickets'), false);
    assert.equal(hasPermission('scanner', 'scan'), true);
  });

  it('supports the all permission and rejects malformed permission values', () => {
    assert.equal(hasPermission({ role: 'super_admin', permissions: ['all'] }, 'users'), true);
    assert.deepEqual(effectivePermissions({ role: 'scanner', permissions: ['scan', '', 42] as any }), ['scan']);
    assert.equal(hasAnyPermission({ role: 'ticket_admin' }, ['scan', 'tickets']), true);
  });
});
