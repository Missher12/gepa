import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('administrator shell layout', () => {
  it('renders the Nixtio floating frosted window with slim left icon rail and pure-white inner stage', () => {
    const layout = readFileSync(new URL('./components/Layout.tsx', import.meta.url), 'utf8');

    assert.match(layout, /nixtio-window-frame/);
    assert.match(layout, /nixtio-icon-rail/);
    assert.match(layout, /nixtio-inner-stage/);
    assert.match(layout, /<header/);
    assert.match(layout, /<aside/);
    assert.doesNotMatch(layout, /data-cleaning/);
    assert.match(layout, /<main className=/);
  });

  it('keeps the workspace at the viewport height for dense operations pages', () => {
    const layout = readFileSync(new URL('./components/Layout.tsx', import.meta.url), 'utf8');

    assert.match(layout, /h-screen/);
    assert.doesNotMatch(layout, /min-h-screen mesh-bg/);
  });
});
