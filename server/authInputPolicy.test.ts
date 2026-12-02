import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeLoginInput } from './authInputPolicy.js';

describe('auth input policy', () => {
  it('accepts bounded string credentials and trims the username', () => {
    assert.deepEqual(normalizeLoginInput({ username: ' admin ', password: 'secret-pass' }), {
      ok: true,
      username: 'admin',
      password: 'secret-pass',
    });
  });

  it('rejects non-string or empty credentials before password comparison', () => {
    assert.deepEqual(normalizeLoginInput({ username: 'admin', password: undefined }), { ok: false });
    assert.deepEqual(normalizeLoginInput({ username: {}, password: 'secret-pass' }), { ok: false });
    assert.deepEqual(normalizeLoginInput({ username: 'admin', password: '' }), { ok: false });
  });

  it('rejects oversized login fields', () => {
    const long = 'x'.repeat(257);
    assert.deepEqual(normalizeLoginInput({ username: long, password: 'secret-pass' }), { ok: false });
    assert.deepEqual(normalizeLoginInput({ username: 'admin', password: long }), { ok: false });
  });
});
