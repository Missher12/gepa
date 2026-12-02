import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isValidIdentity, normalizeIdentity } from './identityPolicy.js';

describe('identity policy', () => {
  it('normalizes a passport into one stable activity identity key', () => {
    assert.deepEqual(normalizeIdentity('passport', ' p-001 '), {
      idType: 'passport', idNumber: 'P-001', key: 'passport:P-001',
    });
  });

  it('rejects malformed identity documents', () => {
    assert.equal(isValidIdentity('idcard', 'abc'), false);
    assert.equal(isValidIdentity('passport', 'P-001'), true);
    assert.equal(isValidIdentity('hk_macau_taiwan', 'H1234567890'), true);
  });
});
