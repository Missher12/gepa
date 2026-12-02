import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('guest access failure handling', () => {
  const portal = readFileSync(new URL('./pages/GuestPortal.tsx', import.meta.url), 'utf8');
  const publicApi = readFileSync(new URL('./publicApi.ts', import.meta.url), 'utf8');
  const imageLoader = readFileSync(new URL('./imageLoader.ts', import.meta.url), 'utf8');
  const monitor = readFileSync(new URL('./pages/ApiMonitor.tsx', import.meta.url), 'utf8');

  it('preserves HTTP status and clears a revoked cached credential', () => {
    assert.match(publicApi, /new PublicApiError\([^,]+, res\.status\)/);
    assert.match(portal, /if \(isGuestAccessRejected\(error\)\) \{?\s*invalidateGuestAccess\(\)/);
    assert.match(portal, /setQrToken\(''\)/);
    assert.match(portal, /clearGuestTicketSession\(eventId\)/);
  });

  it('does not treat authorized photo failures as a missing photo', () => {
    assert.match(imageLoader, /if \(proof\) throw new TicketPhotoLoadError/);
    assert.match(imageLoader, /if \(res\.status === 204\) return ''/);
  });

  it('shows telemetry outages and counts the complete retained minute window', () => {
    assert.match(monitor, /监控连接中断/);
    assert.match(monitor, /freshLogs\.filter\(/);
    assert.doesNotMatch(monitor, /freshLogs\.slice\(0, 20\)/);
  });
});
