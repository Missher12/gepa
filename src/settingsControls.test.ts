import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('system settings controls', () => {
  it('does not present a fixed CSV export format as a configurable option', () => {
    const page = readFileSync(new URL('./pages/Settings.tsx', import.meta.url), 'utf8');

    assert.doesNotMatch(page, /dataExportFormat/);
    assert.match(page, /导出数据固定为 CSV/);
  });
});
