import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

describe('business-password reveal route', () => {
  it('requires event credential access, does not cache plaintext, and audits the reveal', async () => {
    const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');

    assert.match(source, /app\.post\('\/api\/events\/:eventId\/business-password\/reveal', requireAuth, requireEventCredentialAccess/);
    assert.match(source, /Cache-Control', 'private, no-store'/);
    assert.match(source, /PASSWORD_RESET_REQUIRED/);
    assert.match(source, /addAudit\('查看商务密码'/);
  });

  it('does not add recoverable passwords to the ordinary state response', async () => {
    const source = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
    const stateRoute = source.slice(source.indexOf("app.get('/api/state'"), source.indexOf("app.get('/api/public-state'"));

    assert.match(stateRoute, /redactBusinessPassword/);
    assert.doesNotMatch(stateRoute, /businessPassword:\s*password/);
  });
});
