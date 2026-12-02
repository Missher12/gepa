import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'index.ts'), 'utf8');
const apiSource = fs.readFileSync(path.join(here, '../src/api.ts'), 'utf8');
const start = source.indexOf("app.post('/api/events/:eventId/exhibitors/bulk-delete'");
const route = start >= 0 ? source.slice(start, source.indexOf('\napp.', start + 10)) : '';

describe('exhibitor bulk delete route', () => {
  it('requires authenticated event management and write rate limiting', () => {
    assert.match(route, /requireAuth,\s*requireEventManagement,\s*rateLimitWrite/);
  });

  it('deletes against the latest state and writes once inside one locked transaction', () => {
    const lock = route.indexOf('await readStateLocked(conn)');
    const remove = route.indexOf('deleteExhibitorsFromState({');
    const write = route.indexOf('await writeStateLocked(conn, outcome.nextState)');

    assert.ok(lock >= 0, 'route must read the locked state');
    assert.ok(remove > lock, 'deletion policy must run against locked current data');
    assert.ok(write > remove, 'state must be written only after the whole batch validates');
    assert.equal(route.match(/writeStateLocked\(/g)?.length, 1);
    assert.match(route, /await withTransaction\(async \(conn\) =>/);
  });

  it('broadcasts and audits only after the transaction commits', () => {
    const transactionStart = route.indexOf('await withTransaction');
    const transactionEnd = route.indexOf('\n    });', transactionStart);
    const broadcast = route.indexOf("broadcastStateChange('exhibitor-bulk-delete')");
    const audit = route.indexOf("addAudit(\n      '批量删除展商'");

    assert.ok(transactionEnd > transactionStart);
    assert.ok(broadcast > transactionEnd);
    assert.ok(audit > broadcast);
    assert.match(route, /deletedExhibitorCount:\s*outcome\.deletedExhibitorCount/);
    assert.match(route, /deletedSigneeCount:\s*outcome\.deletedSigneeCount/);
    assert.match(route, /deletedVerifyRecordCount:\s*outcome\.deletedVerifyRecordCount/);
    assert.match(route, /_version:\s*Number\(outcome\.nextState\._version/);
  });

  it('maps policy errors and exposes a dedicated frontend command helper', () => {
    assert.match(route, /err instanceof ExhibitorBulkDeleteError \|\| err instanceof ExhibitorOwnershipError/);
    assert.match(apiSource, /export async function deleteExhibitors\(/);
    const helperStart = apiSource.indexOf('export async function deleteExhibitors(');
    const helperEnd = apiSource.indexOf('\n}', helperStart);
    const helper = helperStart >= 0 ? apiSource.slice(helperStart, helperEnd + 2) : '';
    assert.match(helper, /\/exhibitors\/bulk-delete/);
    assert.match(helper, /method:\s*'POST'/);
    assert.doesNotMatch(helper, /\/state|method:\s*'PUT'/);
  });
});
