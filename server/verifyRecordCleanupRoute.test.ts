import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const server = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

function routeSource(start: string, end: string) {
  const startIndex = server.indexOf(start);
  const endIndex = server.indexOf(end, startIndex + start.length);
  assert.notEqual(startIndex, -1, `missing route start: ${start}`);
  assert.notEqual(endIndex, -1, `missing route end: ${end}`);
  return server.slice(startIndex, endIndex);
}

describe('verify record cleanup routes', () => {
  it('deletes one record through a locked dedicated command', () => {
    const route = routeSource(
      "app.delete('/api/check-ins/records/:recordId'",
      "app.post('/api/check-ins/records/cleanup'",
    );

    assert.match(route, /requireAuth, rateLimitWrite/);
    assert.match(route, /withTransaction/);
    assert.match(route, /readStateLocked/);
    assert.match(route, /deleteVerifyRecordFromState/);
    assert.match(route, /writeStateLocked/);
    assert.match(route, /broadcastStateChange\('verify-record-delete'\)/);
    assert.match(route, /addAudit\(\s*'删除核销记录'/);
    assert.doesNotMatch(route, /identityInfo|idNumber|phone/);
    assert.doesNotMatch(route, /\/api\/state/);
  });

  it('bulk-cleans only selected expired records and avoids no-op state writes', () => {
    const route = routeSource(
      "app.post('/api/check-ins/records/cleanup'",
      "app.post('/api/tickets/:ticketId/entry-state'",
    );

    assert.match(route, /requireAuth, rateLimitWrite/);
    assert.match(route, /withTransaction/);
    assert.match(route, /readStateLocked/);
    assert.match(route, /cleanupExpiredVerifyRecordsFromState/);
    assert.match(route, /if \(outcome\.deletedIds\.length > 0\)/);
    assert.match(route, /writeStateLocked/);
    assert.match(route, /broadcastStateChange\('verify-record-cleanup'\)/);
    assert.match(route, /addAudit\(\s*'清理过期核销记录'/);
    assert.doesNotMatch(route, /identityInfo|idNumber|phone/);
    assert.doesNotMatch(route, /\/api\/state/);
  });

  it('returns one consistent deletion result contract from both routes', () => {
    assert.equal(
      (server.match(/deletedCount:/g) || []).length >= 2,
      true,
    );
    assert.match(server, /deletedIds: \[deletedRecord\.id\]/);
    assert.match(server, /deletedCount: outcome\.deletedIds\.length/);
    assert.equal((server.match(/version: stateVersion/g) || []).length, 2);
  });
});
