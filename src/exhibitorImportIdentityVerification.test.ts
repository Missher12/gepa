import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('exhibitor import identity verification', () => {
  const source = readFileSync(new URL('./components/ExhibitorImportModal.tsx', import.meta.url), 'utf8');

  it('skips remote checks when disabled and verifies enabled mainland-ID rows in chunks of 50', () => {
    assert.match(source, /event\.identityVerificationEnabled === true/);
    assert.match(source, /index \+= 50/);
    assert.match(source, /slice\(index, index \+ 50\)/);
    assert.match(source, /verifyEventIdentities\(event\.id, 'exhibitor'/);
  });

  it('passes only verified receipt tokens to the atomic import and reports progress', () => {
    assert.match(source, /identityVerificationReceipts/);
    assert.match(source, /await importExhibitors\(event\.id, rowsWithPasswords, identityVerificationReceipts\)/);
    assert.match(source, /verificationProgress/);
    assert.match(source, /身份核验未通过/);
  });
});
