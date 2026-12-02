import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';

const serverSource = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
const eventsSource = readFileSync(new URL('../src/pages/Events.tsx', import.meta.url), 'utf8');

describe('exhibitor expiry policy', () => {
  it('uses password expiry as the only exhibitor access deadline', () => {
    assert.doesNotMatch(serverSource, /isExpiryPassed\([^)]*linkExpiry/);
    assert.match(serverSource, /isExpiryPassed\([^)]*passwordExpiry/);
  });

  it('does not offer a duplicate link-expiry control or write new values', () => {
    assert.doesNotMatch(eventsSource, /链接过期时间/);
    assert.doesNotMatch(eventsSource, /linkExpiryDays/);
  });
});
