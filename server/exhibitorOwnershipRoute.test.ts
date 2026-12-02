import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, 'index.ts'), 'utf8');
const route = source.slice(source.indexOf("app.put('/api/state'"), source.indexOf("app.use((err: any"));

describe('exhibitor ownership state route', () => {
  it('authorizes explicit exhibitor and containing-event deletes while the state row is locked', () => {
    const lock = route.indexOf('const existing = await readStateLocked(conn)');
    const assertion = route.indexOf('assertExhibitorDeletesAllowed(');
    const write = route.indexOf('await writeStateLocked(conn, verifiedState)');

    assert.ok(lock >= 0, 'state route must lock current state');
    assert.ok(assertion > lock, 'ownership must use the locked state');
    assert.ok(write > assertion, 'ownership must be checked before any state write');
    assert.match(route, /assertExhibitorDeletesAllowed\(\s*arrEvents,\s*deletedIdsFor\('exhibitors'\),\s*deletedIdsFor\('events'\),\s*access,?\s*\)/s);
  });

  it('preserves omitted server events so deletion requires an explicit deletion id', () => {
    const eventsMerge = route.slice(route.indexOf('const mergedEvents'), route.indexOf('// Signees:'));
    assert.match(eventsMerge, /staleWrite:\s*true/);
  });

  it('applies server-owned provenance before business-password normalization and persistence', () => {
    const ownership = route.indexOf('applyExhibitorOwnership(');
    const passwords = route.indexOf('// Preserve unchanged values and encrypt every explicit business-password reset.');
    const write = route.indexOf('await writeStateLocked(conn, verifiedState)');

    assert.ok(ownership >= 0, 'route must apply ownership');
    assert.ok(passwords > ownership, 'ownership must be applied before credential normalization');
    assert.ok(write > passwords, 'state must be written only after ownership and credentials are normalized');
    assert.match(route, /applyExhibitorOwnership\([\s\S]*?arrEvents,[\s\S]*?access,[\s\S]*?new Date\(\)\.toISOString\(\)/);
  });
});
