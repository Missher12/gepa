import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRecoverableBusinessPasswordCipher } from './recoverableBusinessPassword.js';

const key = Buffer.alloc(32, 7).toString('base64url');

describe('recoverable business password cipher', () => {
  it('round-trips a password without storing plaintext in ciphertext', () => {
    const cipher = createRecoverableBusinessPasswordCipher(key);
    const ciphertext = cipher.encrypt('Expo-2026!');

    assert.match(ciphertext, /^bp1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    assert.doesNotMatch(ciphertext, /Expo-2026!/);
    assert.equal(cipher.decrypt(ciphertext), 'Expo-2026!');
  });

  it('rejects malformed and tampered ciphertext', () => {
    const cipher = createRecoverableBusinessPasswordCipher(key);
    const ciphertext = cipher.encrypt('Expo-2026!');

    assert.equal(cipher.decrypt('bp1:bad'), null);
    assert.equal(cipher.decrypt(`${ciphertext}x`), null);
    assert.equal(cipher.decrypt(ciphertext.replace(/^bp1:([^:]+)/, 'bp1:$1!')), null);
  });

  it('rejects a noncanonical base64url encryption key', () => {
    assert.throws(
      () => createRecoverableBusinessPasswordCipher(`${key}!`),
      /BUSINESS_PASSWORD_ENCRYPTION_KEY must be valid base64url/,
    );
  });
});
