import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('public write contention hardening', () => {
  const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const passwordRoute = server.slice(
    server.indexOf("app.post('/api/public/validate-password'"),
    server.indexOf("app.post('/api/public/exhibitor-submit'"),
  );
  const photoRoute = server.slice(
    server.indexOf("app.post('/api/public/ticket-photo'"),
    server.indexOf("app.post('/api/public/ticket-status'"),
  );

  it('performs bcrypt comparisons before taking a write lock', () => {
    const compareIndex = passwordRoute.indexOf('verifyBusinessPassword');
    const lockIndex = passwordRoute.indexOf('await withTransaction');
    assert.ok(compareIndex >= 0);
    assert.ok(lockIndex > compareIndex);
    assert.match(passwordRoute, /const state = await readState\(\)/);
    assert.match(passwordRoute, /const candidates = .*\.filter/s);
    assert.doesNotMatch(passwordRoute, /for \(const exh of \(Array\.isArray\(event\.exhibitors\)/);
  });

  it('rate-limits photo replacement and removes the superseded protected file', () => {
    assert.match(photoRoute, /'ticket-photo'/);
    assert.match(photoRoute, /protectedTicketPhotoStorage\.remove\(replacedPhotoFilename\)/);
  });
});
