import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('guest ticket session setting', () => {
  it('defaults to one hour and provides a bounded administrator control', () => {
    const store = readFileSync(new URL('./store.ts', import.meta.url), 'utf8');
    const settings = readFileSync(new URL('./pages/Settings.tsx', import.meta.url), 'utf8');

    assert.match(store, /guestTicketSessionMinutes: 60/);
    assert.match(settings, /赠票二维码页缓存时长/);
    assert.match(settings, /min="5"/);
    assert.match(settings, /max="1440"/);
    assert.match(settings, /guestTicketSessionMinutes/);
  });
});
