import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('preloaded document metadata', () => {
  it('loads cache metadata from a same-origin module instead of an inline script', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.match(html, /<script type="module" src="\/src\/preloadMeta\.ts"><\/script>/);
    assert.doesNotMatch(html, /<script>\s*\/\/ Set title/);
  });
});
