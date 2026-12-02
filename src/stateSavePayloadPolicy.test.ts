import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('state save payload policy', () => {
  it('does not upload the legacy administrator avatar with every state save', () => {
    const api = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');

    assert.match(api, /adminAvatar: _legacyAdminAvatar/);
    assert.match(api, /settings: persistableSettings/);
  });
});
