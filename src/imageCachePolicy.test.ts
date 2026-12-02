import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appendCacheKey } from './imageCachePolicy.js';

describe('image cache key policy', () => {
  it('moves a refreshed key to the newest position without keeping a duplicate eviction entry', () => {
    assert.deepEqual(appendCacheKey(['setting:logo', 'ticket:one'], 'setting:logo'), ['ticket:one', 'setting:logo']);
  });
});
