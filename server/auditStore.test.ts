import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAuditStore } from './auditStore.js';

describe('audit store', () => {
  it('adds newest entries first and trims to max size', () => {
    const store = createAuditStore(2);
    store.add({ id: '1', time: 't1', action: 'a1', detail: 'd1', user: 'u1' });
    store.add({ id: '2', time: 't2', action: 'a2', detail: 'd2', user: 'u2' });
    store.add({ id: '3', time: 't3', action: 'a3', detail: 'd3', user: 'u3' });
    assert.deepEqual(store.list().map((entry) => entry.id), ['3', '2']);
  });

  it('loads persisted rows without exposing mutable internal state', () => {
    const store = createAuditStore(3);
    store.load([
      { id: '1', time: 't1', action: 'a1', detail: 'd1', user: 'u1' },
    ]);
    const firstList = store.list();
    firstList.push({ id: 'bad', time: 'bad', action: 'bad', detail: 'bad', user: 'bad' });
    assert.deepEqual(store.list().map((entry) => entry.id), ['1']);
  });
});
