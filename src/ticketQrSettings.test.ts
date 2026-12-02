import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('ticket QR setting defaults', () => {
  it('uses the same ten-second safe default in the browser, settings UI, and server', () => {
    const store = readFileSync(new URL('./store.ts', import.meta.url), 'utf8');
    const guestPortal = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');
    const settings = readFileSync(new URL('./pages/Settings.tsx', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8');

    assert.match(store, /qrCodeRefreshInterval: 10/);
    assert.match(guestPortal, /systemSettings\.qrCodeRefreshInterval \|\| 10/);
    assert.match(settings, /qrCodeRefreshInterval: parseInt\(e\.target\.value\) \|\| 10/);
    assert.match(server, /Number\(settings\?\.qrCodeRefreshInterval\) \|\| 10/);
    assert.match(server, /qrCodeRefreshInterval: 10/);
  });
});
