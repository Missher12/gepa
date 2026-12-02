import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('identity verification switch audit ownership', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

  it('records successful switch changes on the server after the state transaction', () => {
    assert.match(source, /identityVerificationChanges/);
    assert.match(source, /addAudit\(\s*change\.enabled \? '开启活动身份核验' : '关闭活动身份核验'/);
    assert.match(source, /await withTransaction[\s\S]*for \(const change of identityVerificationChanges\)/);
  });
});
