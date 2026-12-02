import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultPermissionsForUser,
  hasPagePermission,
  permissionsForRoleSelection,
  roleSelectionForUser,
} from './userPermissionFormPolicy.js';

describe('user permission form policy', () => {
  it('creates a usable scanner when the add-member form is saved untouched', () => {
    assert.equal(roleSelectionForUser(null), 'scanner');
    assert.deepEqual(defaultPermissionsForUser(null), ['scan']);
    assert.deepEqual(permissionsForRoleSelection('scanner', []), ['scan']);
  });

  it('uses the selected preset instead of stale checkbox state', () => {
    assert.deepEqual(permissionsForRoleSelection('ticket_admin', ['events']), [
      'dashboard', 'tickets', 'export',
    ]);
  });

  it('keeps explicit custom permissions authoritative, including an empty list', () => {
    const emptyCustom = { role: 'super_admin', permissions: [] };
    assert.equal(roleSelectionForUser(emptyCustom), '__custom__');
    assert.deepEqual(defaultPermissionsForUser(emptyCustom), []);
    assert.deepEqual(permissionsForRoleSelection('__custom__', []), []);
    assert.equal(hasPagePermission([]), false);
    assert.equal(hasPagePermission(['export']), false);
    assert.equal(hasPagePermission(['users']), true);
  });

  it('recognizes an explicit permission list that exactly matches a preset', () => {
    assert.equal(roleSelectionForUser({
      role: 'scanner',
      permissions: ['scan'],
    }), 'scanner');
  });

  it('expands the legacy all permission when editing a super administrator', () => {
    const superAdmin = { role: 'super_admin', permissions: ['all'] };
    assert.equal(roleSelectionForUser(superAdmin), 'super_admin');
    assert.equal(defaultPermissionsForUser(superAdmin).includes('users'), true);
    assert.equal(defaultPermissionsForUser(superAdmin).includes('api_monitor'), true);
  });
});
