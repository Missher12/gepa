import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hasMatchingStateVersion, isStaleWrite, mergeAdminCollection, mergeScopedAdminCollection } from './stateMerge.js';

type Item = { id: string; name: string; photo?: string };

describe('state merge concurrency helpers', () => {
  it('detects stale writes only when both versions are known and incoming is older', () => {
    assert.equal(isStaleWrite(4, 5), true);
    assert.equal(isStaleWrite(5, 5), false);
    assert.equal(isStaleWrite(6, 5), false);
    assert.equal(isStaleWrite(0, 5), false);
  });

  it('requires an exact numeric base version before accepting guarded writes', () => {
    assert.equal(hasMatchingStateVersion('4', 4), true);
    assert.equal(hasMatchingStateVersion('03', 3), true);
    assert.equal(hasMatchingStateVersion('4', 5), false);
    assert.equal(hasMatchingStateVersion('4.0', 4), false);
    assert.equal(hasMatchingStateVersion('x', 4), false);
  });

  it('preserves server-only items on stale writes', () => {
    const incoming: Item[] = [{ id: 'a', name: 'A edited' }];
    const existing: Item[] = [
      { id: 'a', name: 'A', photo: 'keep-photo' },
      { id: 'b', name: 'B added by another admin' },
    ];

    const merged = mergeAdminCollection<Item>({
      incoming,
      existing,
      deletedIds: [],
      staleWrite: true,
      mergeExisting: (inc: Item, ex: Item) => ({ ...inc, photo: inc.photo || ex.photo }),
    });

    assert.deepEqual(merged, [
      { id: 'a', name: 'A edited', photo: 'keep-photo' },
      { id: 'b', name: 'B added by another admin' },
    ]);
  });

  it('allows explicit deletes even on stale writes', () => {
    const incoming: Item[] = [{ id: 'a', name: 'A edited' }];
    const existing: Item[] = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B deleted by this client' },
    ];

    const merged = mergeAdminCollection<Item>({
      incoming,
      existing,
      deletedIds: ['b'],
      staleWrite: true,
    });

    assert.deepEqual(merged, [{ id: 'a', name: 'A edited' }]);
  });

  it('keeps current authoritative replacement behavior for fresh writes', () => {
    const incoming: Item[] = [{ id: 'a', name: 'A edited' }];
    const existing: Item[] = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B omitted by current client' },
    ];

    const merged = mergeAdminCollection<Item>({
      incoming,
      existing,
      deletedIds: [],
      staleWrite: false,
    });

    assert.deepEqual(merged, [{ id: 'a', name: 'A edited' }]);
  });

  it('preserves records outside an administrator writable scope', () => {
    type VerifyItem = { id: string; name: string; ticketId?: string; signeeId?: string };
    const incoming: VerifyItem[] = [{ id: 'ticket-a', ticketId: 't-1', name: 'Ticket edited' }];
    const existing: VerifyItem[] = [
      { id: 'ticket-a', ticketId: 't-1', name: 'Ticket' },
      { id: 'signee-b', signeeId: 's-1', name: 'Sign-in record' },
    ];

    const merged = mergeScopedAdminCollection({
      incoming,
      existing,
      deletedIds: ['signee-b'],
      staleWrite: false,
      isWritable: item => !!item.ticketId,
    });

    assert.deepEqual(merged, [
      { id: 'ticket-a', ticketId: 't-1', name: 'Ticket edited' },
      { id: 'signee-b', signeeId: 's-1', name: 'Sign-in record' },
    ]);
  });
});
