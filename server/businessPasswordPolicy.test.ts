import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { createRecoverableBusinessPasswordCipher } from './recoverableBusinessPassword.js';
import {
  BUSINESS_PASSWORD_MASK,
  hashBusinessPassword,
  isBcryptHash,
  isBusinessPasswordMask,
  isRecoverableBusinessPassword,
  migrateBusinessPassword,
  normalizeIncomingBusinessPassword,
  redactBusinessPassword,
  verifyBusinessPassword,
} from './businessPasswordPolicy.js';

const recoverablePasswordKey = Buffer.alloc(32, 7).toString('base64url');

describe('business password policy', () => {
  it('detects supported bcrypt hashes and verifies them', async () => {
    const hash = await bcrypt.hash('correct-password', 4);

    assert.equal(isBcryptHash(hash), true);
    assert.equal(isBcryptHash('$2a$10$not-a-complete-bcrypt-hash'), false);
    assert.equal(await verifyBusinessPassword('correct-password', hash), true);
    assert.equal(await verifyBusinessPassword('wrong-password', hash), false);
  });

  it('treats legacy $2y$ bcrypt hashes as hashes rather than plaintext', async () => {
    const originalHash = await bcrypt.hash('legacy-password', 4);
    const legacyHash = originalHash.replace(/^\$2b\$/, '$2y$');

    assert.equal(isBcryptHash(legacyHash), true);
    assert.equal(await verifyBusinessPassword('legacy-password', legacyHash), true);
    assert.equal(await verifyBusinessPassword(legacyHash, legacyHash), false);
  });

  it('verifies plaintext legacy values without needing a decryptor', async () => {
    assert.equal(await verifyBusinessPassword('legacy-password', 'legacy-password'), true);
    assert.equal(await verifyBusinessPassword('wrong-password', 'legacy-password'), false);
  });

  it('verifies AES legacy values only through the injected decrypt callback', async () => {
    const decryptCalls: string[] = [];
    const decrypt = async (ciphertext: string) => {
      decryptCalls.push(ciphertext);
      return ciphertext === 'aes:legacy' ? 'legacy-password' : null;
    };

    assert.equal(await verifyBusinessPassword('legacy-password', 'aes:legacy', decrypt), true);
    assert.equal(await verifyBusinessPassword('wrong-password', 'aes:legacy', decrypt), false);
    assert.equal(await verifyBusinessPassword('legacy-password', 'aes:legacy'), false);
    assert.deepEqual(decryptCalls, ['aes:legacy', 'aes:legacy']);
  });

  it('verifies a recoverable password and rejects a different password', async () => {
    const cipher = createRecoverableBusinessPasswordCipher(recoverablePasswordKey);
    const stored = cipher.encrypt('Expo-2026!');

    assert.equal(isRecoverableBusinessPassword(stored), true);
    assert.equal(await verifyBusinessPassword('Expo-2026!', stored, cipher.decrypt), true);
    assert.equal(await verifyBusinessPassword('wrong', stored, cipher.decrypt), false);
  });

  it('redacts every stored password with one fixed marker', () => {
    assert.equal(BUSINESS_PASSWORD_MASK, '(已设置，不可查看，请重置)');
    assert.equal(isBusinessPasswordMask(BUSINESS_PASSWORD_MASK), true);
    assert.equal(isBusinessPasswordMask('••••••'), false);
    assert.equal(redactBusinessPassword('plaintext-secret'), BUSINESS_PASSWORD_MASK);
    assert.equal(redactBusinessPassword('aes:legacy'), BUSINESS_PASSWORD_MASK);
    assert.equal(redactBusinessPassword('$2b$10$stored-hash'), BUSINESS_PASSWORD_MASK);
    assert.equal(redactBusinessPassword(''), '');
    assert.equal(redactBusinessPassword(undefined), undefined);
  });

  it('preserves an existing value for the fixed mask and empty incoming values', async () => {
    const existing = await bcrypt.hash('existing-password', 4);

    assert.equal(await normalizeIncomingBusinessPassword(BUSINESS_PASSWORD_MASK, existing), existing);
    assert.equal(await normalizeIncomingBusinessPassword('', existing), existing);
    assert.equal(await normalizeIncomingBusinessPassword('   ', existing), existing);
  });

  it('uses the configured encryptor for a newly saved business password', async () => {
    const cipher = createRecoverableBusinessPasswordCipher(recoverablePasswordKey);
    const normalized = await normalizeIncomingBusinessPassword('Expo-2026!', undefined, cipher.encrypt);

    assert.equal(typeof normalized, 'string');
    assert.match(normalized as string, /^bp1:/);
    assert.equal(cipher.decrypt(normalized as string), 'Expo-2026!');
  });

  it('rejects a newly saved password when encryption is not configured', async () => {
    await assert.rejects(
      normalizeIncomingBusinessPassword('new-password'),
      /Business password encryption is not configured/,
    );
  });

  it('returns a one-way bcrypt replacement only after a legacy value matches', async () => {
    const decrypt = (ciphertext: string) => ciphertext === 'aes:legacy' ? 'legacy-password' : null;

    const migratedPlaintext = await migrateBusinessPassword({
      submittedPassword: 'legacy-password',
      storedPassword: 'legacy-password',
      decryptLegacy: decrypt,
    });
    assert.equal(typeof migratedPlaintext, 'string');
    assert.equal(await bcrypt.compare('legacy-password', migratedPlaintext as string), true);

    const migratedAes = await migrateBusinessPassword({
      submittedPassword: 'legacy-password',
      storedPassword: 'aes:legacy',
      decryptLegacy: decrypt,
    });
    assert.equal(typeof migratedAes, 'string');
    assert.equal(await bcrypt.compare('legacy-password', migratedAes as string), true);

    assert.equal(await migrateBusinessPassword({
      submittedPassword: 'wrong-password',
      storedPassword: 'legacy-password',
      decryptLegacy: decrypt,
    }), undefined);
  });

  it('does not one-way migrate a recoverable password after a successful verification', async () => {
    const cipher = createRecoverableBusinessPasswordCipher(recoverablePasswordKey);
    const stored = cipher.encrypt('Expo-2026!');

    assert.equal(await migrateBusinessPassword({
      submittedPassword: 'Expo-2026!',
      storedPassword: stored,
      decryptStored: cipher.decrypt,
    }), undefined);
  });

  it('does not branch away before the timing-safe comparison for unequal lengths', async () => {
    const source = await readFile(new URL('./businessPasswordPolicy.ts', import.meta.url), 'utf8');

    assert.match(source, /const paddedLength = Math\.max\(leftBuffer\.length, rightBuffer\.length\)/);
    assert.match(source, /crypto\.timingSafeEqual\(paddedLeft, paddedRight\)/);
    assert.doesNotMatch(source, /return leftBuffer\.length === rightBuffer\.length && crypto\.timingSafeEqual/);
  });

  it('never returns a plaintext value from response redaction', () => {
    const storedValues = ['plaintext-secret', 'aes:legacy', '$2b$10$stored-hash'];
    for (const storedValue of storedValues) {
      assert.notEqual(redactBusinessPassword(storedValue), storedValue);
      assert.equal(redactBusinessPassword(storedValue), BUSINESS_PASSWORD_MASK);
    }
  });
});
