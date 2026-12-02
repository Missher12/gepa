import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('dashboard chart layout', () => {
  it('gives the responsive chart a stable minimum size during page animation and uses pure Flex layout', () => {
    const dashboard = readFileSync(new URL('./pages/Dashboard.tsx', import.meta.url), 'utf8');

    assert.match(dashboard, /<ResponsiveContainer[^>]*minWidth=\{0\}[^>]*minHeight=\{220\}/);
    assert.doesNotMatch(dashboard, /\bgrid-cols-/);
  });

  it('keeps the API monitor chart measurable while its tab animates in', () => {
    const apiMonitor = readFileSync(new URL('./pages/ApiMonitor.tsx', import.meta.url), 'utf8');

    assert.match(apiMonitor, /<ResponsiveContainer[^>]*width="100%"[^>]*height=\{200\}[^>]*minWidth=\{0\}/);
  });
});
