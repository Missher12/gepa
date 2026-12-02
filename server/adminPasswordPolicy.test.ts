import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { describe, it } from 'node:test';
import { hashInitialAdminPassword, verifyAdminPassword } from './adminPasswordPolicy.ts';

describe('administrator password policy', () => {
  it('uses the stored administrator password instead of keeping the bootstrap password active', async () => {
    const storedPassword = await bcrypt.hash('new-profile-password', 4);

    assert.equal(await verifyAdminPassword({
      submittedPassword: 'bootstrap-password',
      storedPassword,
      bootstrapPassword: 'bootstrap-password',
    }), false);
    assert.equal(await verifyAdminPassword({
      submittedPassword: 'new-profile-password',
      storedPassword,
      bootstrapPassword: 'bootstrap-password',
    }), true);
  });

  it('uses the bootstrap password only when no stored administrator password exists', async () => {
    assert.equal(await verifyAdminPassword({
      submittedPassword: 'bootstrap-password',
      storedPassword: undefined,
      bootstrapPassword: 'bootstrap-password',
    }), true);
    assert.equal(await verifyAdminPassword({
      submittedPassword: 'wrong-password',
      storedPassword: undefined,
      bootstrapPassword: 'bootstrap-password',
    }), false);
  });

  it('hashes the bootstrap password before a fresh administrator record is persisted', async () => {
    const hashed = await hashInitialAdminPassword('fresh-secure-password');

    assert.notEqual(hashed, 'fresh-secure-password');
    assert.equal(await bcrypt.compare('fresh-secure-password', hashed), true);
  });
});
