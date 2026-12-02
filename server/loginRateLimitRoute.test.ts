import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

describe('login rate limit route policy', () => {
  it('checks and resets independent IP and privacy-preserving account quotas', async () => {
    const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
    const start = source.indexOf("app.post('/api/auth/login'");
    const end = source.indexOf("app.post('/api/auth/logout'", start);
    assert.notEqual(start, -1);
    assert.notEqual(end, -1);
    const route = source.slice(start, end);

    assert.match(route, /rateLimitKey\('login', ip\)/);
    assert.match(route, /rateLimitSubjectKey\('login-account', username\)/);
    assert.match(route, /rateLimiter\.check\(accountRateKey, 10, 5 \* 60_000\)/);
    assert.match(route, /if \(!ipAllowed \|\| !accountAllowed\)/);
    assert.equal((route.match(/rateLimiter\.reset\(accountRateKey\)/g) || []).length, 2);
  });
});
