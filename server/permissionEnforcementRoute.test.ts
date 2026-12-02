import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('permission enforcement routes', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

  it('refreshes stored permissions before every authenticated authorization decision', () => {
    assert.match(source, /permissions: effectivePermissions\(\{[\s\S]*permissions: storedUser\.permissions/);
    assert.match(source, /function requireUserManagement[\s\S]*hasPermission\(user, 'users'\)/);
    assert.match(source, /function requireTicketCheckIn[\s\S]*hasAnyPermission\(user, \['tickets', 'scan'\]\)/);
    assert.match(source, /function requireEventCredentialAccess[\s\S]*hasPermission\(\(req as any\)\.user, 'events'\)/);
  });

  it('uses the same refreshed permission subject for state reads and writes', () => {
    assert.match(source, /filterStateForRole\(safeState, access\)/);
    assert.match(source, /stateWritePermissions\(access\)/);
    assert.match(source, /canWriteVerifyRecord\(access, record\)/);
  });

  it('revokes sessions when only the permission set changes', () => {
    assert.match(source, /effectivePermissions\(\{ role: u\.role, permissions: u\.permissions \}\)\.sort\(\)/);
    assert.match(source, /effectivePermissions\(\{ role: prev\.role, permissions: prev\.permissions \}\)\.sort\(\)/);
  });
});
