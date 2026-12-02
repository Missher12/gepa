import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'index.ts'), 'utf8');
const start = source.indexOf("app.post('/api/events/:eventId/exhibitors/import'");
const route = start >= 0 ? source.slice(start, source.indexOf('\napp.', start + 10)) : '';

describe('exhibitor bulk import route', () => {
  it('requires authenticated event management and write rate limiting', () => {
    assert.match(route, /requireAuth,\s*requireEventManagement,\s*rateLimitWrite/);
    assert.match(source, /function requireEventManagement[\s\S]*?hasPermission\(\(req as any\)\.user,\s*'events'\)/);
  });

  it('validates and writes the whole import under one locked transaction', () => {
    const lock = route.indexOf('await readStateLocked(conn)');
    const prepare = route.indexOf('prepareExhibitorImport({');
    const encrypt = route.indexOf('normalizeIncomingBusinessPassword(');
    const write = route.indexOf('await writeStateLocked(conn, nextState)');

    assert.ok(lock >= 0, 'route must read the locked state');
    assert.ok(prepare > lock, 'validation must use locked current data');
    assert.ok(encrypt > prepare, 'credentials must be normalized only after all rows validate');
    assert.ok(write > encrypt, 'state must be written after validation and encryption');
    assert.equal(route.match(/writeStateLocked\(/g)?.length, 1);
    assert.match(route, /await withTransaction\(async \(conn\) =>/);
  });

  it('never returns imported plaintext passwords and broadcasts only after commit', () => {
    assert.doesNotMatch(route, /res\.json\([^\n]*password/);
    const transactionEnd = route.indexOf('});', route.indexOf('await withTransaction'));
    const broadcast = route.indexOf("broadcastStateChange('exhibitor-import')");
    assert.ok(broadcast > transactionEnd);
    assert.match(route, /addAudit\('批量导入展商'/);
  });
});
