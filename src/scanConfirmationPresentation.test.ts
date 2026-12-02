import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('scan confirmation presentation', () => {
  it('loads protected ticket photos through the authenticated image route', () => {
    const scan = readFileSync(new URL('./pages/Scan.tsx', import.meta.url), 'utf8');

    assert.match(scan, /const photoUrl = data\.photo \? await loadTicketPhoto\(tid\) : '';/);
    assert.match(scan, /photoLoadingRef\.current\.delete\(record\.ticketId\);/);
    assert.doesNotMatch(scan, /photo:\s*data\.photo\s*\|\|\s*''/);
  });

  it('disables confirmation until ticket details are ready', () => {
    const scan = readFileSync(new URL('./pages/Scan.tsx', import.meta.url), 'utf8');

    assert.match(scan, /disabled=\{!canConfirmPendingScan \|\| isConfirming\}/);
    assert.match(scan, /票据信息加载失败/);
  });

  it('offers an explicit camera permission action and retry path', () => {
    const scan = readFileSync(new URL('./pages/Scan.tsx', import.meta.url), 'utf8');

    assert.match(scan, /navigator\.permissions\.query/);
    assert.match(scan, /permission\.state === 'granted'/);
    assert.match(scan, /onClick=\{startScanner\}/);
    assert.match(scan, /授权并启用摄像头/);
    assert.match(scan, /重新授权/);
  });
});
